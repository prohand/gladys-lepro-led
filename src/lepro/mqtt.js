// -----------------------------------------------------------------------------
// Minimal MQTT 3.1.1 client (QoS 0 publish, QoS 0 subscriptions), over TLS.
//
// The Lepro cloud broker is reached with a client certificate; this is all
// the integration needs from MQTT: connect, subscribe, publish, receive, keep
// alive, reconnect. Written here rather than pulled from npm so the SDK stays
// the integration's only runtime dependency.
//
// The socket factory is injectable: the tests drive the client through an
// in-memory duplex stream, never the network.
// -----------------------------------------------------------------------------

import { EventEmitter } from 'node:events';
import tls from 'node:tls';

export const PACKET = {
  CONNECT: 1,
  CONNACK: 2,
  PUBLISH: 3,
  PUBACK: 4,
  SUBSCRIBE: 8,
  SUBACK: 9,
  PINGREQ: 12,
  PINGRESP: 13,
  DISCONNECT: 14,
};

const KEEPALIVE_SECONDS = 60;
const RECONNECT_MIN_MS = 5_000;
const RECONNECT_MAX_MS = 120_000;
const CONNECT_TIMEOUT_MS = 20_000;

// --- Encoding ----------------------------------------------------------------

export function encodeLength(length) {
  const bytes = [];
  let value = length;
  do {
    let byte = value % 128;
    value = Math.floor(value / 128);
    if (value > 0) byte |= 0x80;
    bytes.push(byte);
  } while (value > 0);
  return Buffer.from(bytes);
}

function encodeString(text) {
  const body = Buffer.from(text, 'utf8');
  const length = Buffer.alloc(2);
  length.writeUInt16BE(body.length);
  return Buffer.concat([length, body]);
}

function packet(firstByte, ...parts) {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([firstByte]), encodeLength(body.length), body]);
}

export function encodeConnect(clientId, keepalive = KEEPALIVE_SECONDS) {
  const header = Buffer.concat([
    encodeString('MQTT'),
    Buffer.from([4, 0x02]), // protocol level 3.1.1, clean session
    Buffer.from([keepalive >> 8, keepalive & 0xff]),
  ]);
  return packet(PACKET.CONNECT << 4, header, encodeString(clientId));
}

export function encodeSubscribe(packetId, topics) {
  const id = Buffer.from([packetId >> 8, packetId & 0xff]);
  const list = topics.map((topic) => Buffer.concat([encodeString(topic), Buffer.from([0])]));
  return packet((PACKET.SUBSCRIBE << 4) | 0x02, id, ...list);
}

export function encodePublish(topic, payload) {
  return packet(PACKET.PUBLISH << 4, encodeString(topic), Buffer.from(payload));
}

const encodePuback = (packetId) =>
  packet(PACKET.PUBACK << 4, Buffer.from([packetId >> 8, packetId & 0xff]));
const PINGREQ = Buffer.from([PACKET.PINGREQ << 4, 0]);
const DISCONNECT = Buffer.from([PACKET.DISCONNECT << 4, 0]);

// --- Decoding ----------------------------------------------------------------

/**
 * Split a byte stream into MQTT packets. Returns the complete packets and the
 * bytes left over (an incomplete packet, kept for the next chunk).
 */
export function decodePackets(buffer) {
  const packets = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    let multiplier = 1;
    let length = 0;
    let index = offset + 1;
    let byte;
    do {
      if (index >= buffer.length) {
        return { packets, rest: buffer.subarray(offset) };
      }
      byte = buffer[index];
      length += (byte & 0x7f) * multiplier;
      multiplier *= 128;
      index += 1;
    } while (byte & 0x80);
    if (index + length > buffer.length) {
      break;
    }
    packets.push({
      type: buffer[offset] >> 4,
      flags: buffer[offset] & 0x0f,
      body: buffer.subarray(index, index + length),
    });
    offset = index + length;
  }
  return { packets, rest: buffer.subarray(offset) };
}

export function decodePublish({ flags, body }) {
  const topicLength = body.readUInt16BE(0);
  const topic = body.subarray(2, 2 + topicLength).toString('utf8');
  const qos = (flags >> 1) & 0x03;
  let offset = 2 + topicLength;
  let packetId;
  if (qos > 0) {
    packetId = body.readUInt16BE(offset);
    offset += 2;
  }
  return { topic, qos, packetId, payload: body.subarray(offset) };
}

// --- Client ------------------------------------------------------------------

/**
 * Events: 'connect', 'close', 'message' (topic, payloadBuffer), 'error' (err).
 * `error` is only emitted with listeners, so a broker outage never crashes the
 * process: the client logs through its listeners and reconnects.
 */
export class MqttClient extends EventEmitter {
  /**
   * @param {object} options
   * @param {string} options.host
   * @param {number} options.port
   * @param {string} options.clientId
   * @param {object} [options.tls] ca / cert / key (PEM strings)
   * @param {(options: object) => import('node:stream').Duplex} [options.connectSocket]
   */
  constructor({ host, port, clientId, tls: tlsOptions = {}, connectSocket }) {
    super();
    this.host = host;
    this.port = port;
    this.clientId = clientId;
    this.tlsOptions = tlsOptions;
    this.connectSocket =
      connectSocket ?? ((options) => tls.connect({ ...options, servername: options.host }));
    this.subscriptions = new Set();
    this.connected = false;
    this.socket = null;
    this.stopped = true;
    this.nextPacketId = 1;
    this.reconnectDelay = RECONNECT_MIN_MS;
    this.timers = {};
  }

  start() {
    this.stopped = false;
    this.open();
  }

  stop() {
    this.stopped = true;
    this.clearTimers();
    if (this.socket) {
      if (this.connected) {
        this.socket.write(DISCONNECT);
      }
      this.socket.end();
      this.socket.destroy();
    }
    this.socket = null;
    this.connected = false;
  }

  subscribe(topic) {
    if (this.subscriptions.has(topic)) {
      return;
    }
    this.subscriptions.add(topic);
    if (this.connected) {
      this.socket.write(encodeSubscribe(this.packetId(), [topic]));
    }
  }

  /** Publish at QoS 0. Resolves `false` when the broker is not connected. */
  publish(topic, payload) {
    if (!this.connected) {
      return false;
    }
    this.socket.write(encodePublish(topic, payload));
    return true;
  }

  packetId() {
    const id = this.nextPacketId;
    this.nextPacketId = id >= 0xffff ? 1 : id + 1;
    return id;
  }

  open() {
    let pending = Buffer.alloc(0);
    const socket = this.connectSocket({ host: this.host, port: this.port, ...this.tlsOptions });
    this.socket = socket;
    this.timers.connect = setTimeout(() => {
      this.fail(new Error('MQTT connection timed out'));
    }, CONNECT_TIMEOUT_MS);

    const onReady = () => socket.write(encodeConnect(this.clientId));
    // A TLS socket says `secureConnect`; a plain test stream is ready at once.
    if (typeof socket.once === 'function' && socket.encrypted) {
      socket.once('secureConnect', onReady);
    } else {
      queueMicrotask(onReady);
    }

    socket.on('data', (chunk) => {
      const { packets, rest } = decodePackets(Buffer.concat([pending, chunk]));
      pending = rest;
      for (const received of packets) {
        this.handlePacket(received);
      }
    });
    socket.on('error', (err) => this.fail(err));
    socket.on('close', () => {
      if (socket === this.socket) {
        this.onClosed();
      }
    });
  }

  handlePacket(received) {
    switch (received.type) {
      case PACKET.CONNACK: {
        const code = received.body[1];
        if (code !== 0) {
          this.fail(new Error(`MQTT connection refused (code ${code})`));
          return;
        }
        clearTimeout(this.timers.connect);
        this.connected = true;
        this.reconnectDelay = RECONNECT_MIN_MS;
        if (this.subscriptions.size > 0) {
          this.socket.write(encodeSubscribe(this.packetId(), [...this.subscriptions]));
        }
        this.timers.ping = setInterval(
          () => this.socket?.write(PINGREQ),
          (KEEPALIVE_SECONDS * 1000) / 2,
        );
        this.emit('connect');
        return;
      }
      case PACKET.PUBLISH: {
        const message = decodePublish(received);
        if (message.qos === 1) {
          this.socket.write(encodePuback(message.packetId));
        }
        this.emit('message', message.topic, message.payload);
        return;
      }
      default:
        // SUBACK, PINGRESP, PUBACK: nothing to do.
        return;
    }
  }

  fail(err) {
    if (this.listenerCount('error') > 0) {
      this.emit('error', err);
    }
    this.socket?.destroy();
    this.onClosed();
  }

  onClosed() {
    const wasConnected = this.connected;
    this.clearTimers();
    this.connected = false;
    this.socket = null;
    if (wasConnected) {
      this.emit('close');
    }
    if (!this.stopped && !this.timers.reconnect) {
      const delay = this.reconnectDelay;
      this.reconnectDelay = Math.min(this.reconnectDelay * 2, RECONNECT_MAX_MS);
      this.timers.reconnect = setTimeout(() => {
        this.timers.reconnect = undefined;
        if (!this.stopped) this.open();
      }, delay);
    }
  }

  clearTimers() {
    clearTimeout(this.timers.connect);
    clearInterval(this.timers.ping);
    clearTimeout(this.timers.reconnect);
    this.timers = {};
  }
}
