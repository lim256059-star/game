import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';

import 'package:bigfish_app/models.dart';

void main() {
  test('RoomState parses server snapshot', () {
    final json = jsonDecode('''
    {
      "v":1,
      "type":"room_state",
      "tick":5,
      "serverTimeMs":1000,
      "phase":"playing",
      "roomCode":"ABC123",
      "world":{"width":1000,"height":1000},
      "remainingMs":170000,
      "players":[
        {"id":"p1","role":"host","x":10,"y":20,"size":1.2,"fishEaten":3,"connected":true,"boost":{"active":false,"remainingMs":0,"cooldownMs":1000}}
      ],
      "fish":[{"id":"f1","x":5,"y":6}],
      "items":[{"id":"i1","x":7,"y":8,"type":"cooldown"}]
    }
    ''') as Map<String, dynamic>;
    final state = RoomState.fromJson(json);
    expect(state.tick, 5);
    expect(state.phase, 'playing');
    expect(state.players.length, 1);
    expect(state.players.first.size, 1.2);
    expect(state.players.first.fishEaten, 3);
    expect(state.fish.length, 1);
    expect(state.items.length, 1);
    expect(state.items.first.type, 'cooldown');
  });

  test('RoomState.tryParse ignores non-room messages', () {
    final state = RoomState.tryParse('{"type":"error","code":"X"}');
    expect(state, isNull);
  });
}
