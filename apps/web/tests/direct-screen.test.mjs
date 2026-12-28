import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { ConnectionState, RoomEvent, Track } from 'livekit-client';
import { DirectScreen } from '../src/features/app/call/directScreen.ts';

const topic = 'ezydc.screen.direct.v1';
const offer = { id: '11111111-1111-4111-8111-111111111111', type: 'offer', sdp: 'v=0\r\n' };

class PeerConnection {
  closed = false;
  iceGatheringState = 'complete';
  async setRemoteDescription(description) { this.remoteDescription = description; }
  async createAnswer() { return { type: 'answer', sdp: 'v=0\r\n' }; }
  async setLocalDescription(description) { this.localDescription = description; }
  close() { this.closed = true; }
}

function setup(t) {
  const previousWindow = globalThis.window;
  const previousConnection = globalThis.RTCPeerConnection;
  globalThis.window = { setTimeout, clearTimeout };
  const instances = [];
  globalThis.RTCPeerConnection = class extends PeerConnection {
    constructor() { super(); instances.push(this); }
  };
  const peer = { identity: 'friend', permissions: { canPublish: true, canPublishSources: [Track.sourceToProto(Track.Source.ScreenShare)] } };
  const sends = [];
  const room = Object.assign(new EventEmitter(), {
    state: ConnectionState.Connected,
    remoteParticipants: new Map([[peer.identity, peer]]),
    localParticipant: {
      publishData: async (packet, options) => sends.push({ signal: JSON.parse(new TextDecoder().decode(packet)), options }),
    },
  });
  const views = [];
  const errors = [];
  const screen = new DirectScreen(room, (view) => views.push(view), (error) => errors.push(error));
  t.after(() => {
    screen.dispose();
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousConnection === undefined) delete globalThis.RTCPeerConnection;
    else globalThis.RTCPeerConnection = previousConnection;
  });
  const receive = (payload, sender = peer) => room.emit(RoomEvent.DataReceived, new TextEncoder().encode(JSON.stringify(payload)), sender, 0, topic);
  return { room, peer, sends, views, errors, screen, receive, instances };
}

test('direct screen asks first and ends when a third participant joins', async (t) => {
  const { room, peer, sends, views, screen, receive, instances } = setup(t);
  receive(offer);
  assert.deepEqual(views.map((v) => v.state), ['invited']);
  assert.equal(instances.length, 0);

  await screen.accept();
  assert.equal(instances.length, 1);
  assert.equal(sends[0].signal.type, 'answer');
  assert.deepEqual(sends[0].options.destinationIdentities, [peer.identity]);

  room.remoteParticipants.set('third', { identity: 'third' });
  room.emit(RoomEvent.ParticipantConnected);
  await Promise.resolve();
  assert.equal(views.at(-1), null);
  assert.equal(instances[0].closed, true);
  assert.equal(sends[1].signal.type, 'stop');
});

test('direct screen ignores invitations from participants without the screen permission', (t) => {
  const { receive, peer, views, instances } = setup(t);
  const restricted = { ...peer, permissions: { canPublish: true, canPublishSources: [Track.sourceToProto(Track.Source.Microphone)] } };
  receive(offer, restricted);
  receive(offer, { ...peer, identity: 'not-in-room' });
  assert.deepEqual(views, []);
  assert.deepEqual(instances, []);
});
