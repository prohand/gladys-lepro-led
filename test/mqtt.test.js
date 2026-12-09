import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import {
  MqttClient,
  PACKET,
  decodePackets,
  decodePublish,
  encodeConnect,
  encodeLength,
  encodePublish,
  encodeSubscribe,
} from '../src/lepro/mqtt.js';

// An in-memory socket: what the client writes is read from `sent`, what the
// "broker" pushes is written to `socket.push`.
function fakeSocket() {
  const socket = new PassThrough();
  const sent = [];
  socket.write = (chunk) => {
    sent.push(...decodePackets(Buffer.from(chunk)).packets);
    return true;
  };
  return { socket, sent };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));
const CONNACK_OK = Buffer.from([PACKET.CONNACK << 4, 2, 0, 0]);

test('remaining lengths use the MQTT variable-length encoding', () => {
  assert.deepEqual([...encodeLength(0)], [0]);
  assert.deepEqual([...encodeLength(127)], [127]);
  assert.deepEqual([...encodeLength(128)], [0x80, 0x01]);
  assert.deepEqual([...encodeLength(16383)], [0xff, 0x7f]);
});

test('CONNECT, SUBSCRIBE and PUBLISH packets decode back', () => {
  const [connect] = decodePackets(encodeConnect('lepro-app-1')).packets;
  assert.equal(connect.type, PACKET.CONNECT);
  assert.equal(connect.body.subarray(2, 6).toString(), 'MQTT');
  assert.equal(connect.body[6], 4, 'protocol level 3.1.1');
  assert.ok(connect.body.toString().endsWith('lepro-app-1'));

  const [subscribe] = decodePackets(encodeSubscribe(7, ['le/1/prp/#'])).packets;
  assert.equal(subscribe.type, PACKET.SUBSCRIBE);
  assert.equal(subscribe.flags, 2);
  assert.equal(subscribe.body.readUInt16BE(0), 7);

  const long = 'x'.repeat(300);
  const [publish] = decodePackets(encodePublish('le/1/prp/set', long)).packets;
  const message = decodePublish(publish);
  assert.equal(message.topic, 'le/1/prp/set');
  assert.equal(message.payload.toString(), long);
});

test('decodePackets keeps an incomplete packet for the next chunk', () => {
  const bytes = encodePublish('t', 'hello');
  const first = decodePackets(bytes.subarray(0, 4));
  assert.equal(first.packets.length, 0);
  const second = decodePackets(Buffer.concat([first.rest, bytes.subarray(4)]));
  assert.equal(second.packets.length, 1);
  assert.equal(second.rest.length, 0);
});

test('the client connects, subscribes, publishes and receives', async () => {
  const { socket, sent } = fakeSocket();
  const client = new MqttClient({
    host: 'broker',
    port: 8883,
    clientId: 'lepro-app-test',
    connectSocket: () => socket,
  });
  const received = [];
  client.on('message', (topic, payload) => received.push([topic, payload.toString()]));
  client.subscribe('le/1/prp/#');
  assert.equal(client.publish('le/1/prp/get', '{}'), false, 'nothing is sent before CONNACK');

  client.start();
  await flush();
  assert.equal(sent[0].type, PACKET.CONNECT);

  socket.push(CONNACK_OK);
  await flush();
  assert.equal(client.connected, true);
  assert.equal(sent[1].type, PACKET.SUBSCRIBE, 'subscriptions are sent once connected');

  assert.equal(client.publish('le/1/prp/get', '{"d":["d1"]}'), true);
  assert.equal(decodePublish(sent[2]).topic, 'le/1/prp/get');

  // A QoS 1 message is acknowledged.
  const qos1 = Buffer.concat([
    Buffer.from([(PACKET.PUBLISH << 4) | 0x02, 2 + 9 + 2 + 2]),
    Buffer.from([0, 9]),
    Buffer.from('le/1/prp/'),
    Buffer.from([0, 5]),
    Buffer.from('{}'),
  ]);
  socket.push(Buffer.concat([encodePublish('le/1/prp/rpt', '{"d":{"d1":1}}'), qos1]));
  await flush();
  assert.deepEqual(received[0], ['le/1/prp/rpt', '{"d":{"d1":1}}']);
  assert.equal(sent.at(-1).type, PACKET.PUBACK);

  client.stop();
  assert.equal(sent.at(-1).type, PACKET.DISCONNECT);
  assert.equal(client.connected, false);
});

test('a refused connection is reported and retried', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const sockets = [];
  const client = new MqttClient({
    host: 'broker',
    port: 8883,
    clientId: 'c',
    connectSocket: () => {
      const fake = fakeSocket();
      sockets.push(fake);
      return fake.socket;
    },
  });
  const errors = [];
  client.on('error', (err) => errors.push(err.message));
  client.start();
  sockets[0].socket.push(Buffer.from([PACKET.CONNACK << 4, 2, 0, 5]));
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(errors[0], /refused \(code 5\)/);
  assert.equal(sockets.length, 1);
  t.mock.timers.tick(5_000);
  assert.equal(sockets.length, 2, 'a new connection after the backoff delay');
  client.stop();
});
