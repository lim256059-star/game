import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

Map<String, dynamic> _decode(dynamic event) =>
    jsonDecode(event as String) as Map<String, dynamic>;

Future<Map<String, dynamic>> _waitFor(
  List<Map<String, dynamic>> messages,
  bool Function(Map<String, dynamic>) predicate, {
  Duration timeout = const Duration(seconds: 5),
}) async {
  final existing = messages.cast<Map<String, dynamic>?>().firstWhere(
        (m) => m != null && predicate(m),
        orElse: () => null,
      );
  if (existing != null) return existing;
  final completer = Completer<Map<String, dynamic>>();
  final timer = Timer(timeout, () {
    if (!completer.isCompleted) {
      completer.completeError(TimeoutException('timeout waiting for message'));
    }
  });
  () async {
    while (!completer.isCompleted) {
      final found = messages.cast<Map<String, dynamic>?>().firstWhere(
            (m) => m != null && predicate(m),
            orElse: () => null,
          );
      if (found != null) {
        completer.complete(found);
        break;
      }
      await Future<void>.delayed(const Duration(milliseconds: 25));
    }
  }();
  final result = await completer.future;
  timer.cancel();
  return result;
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('two clients see consistent room state', (WidgetTester tester) async {
    await tester.pumpWidget(const MaterialApp(home: SizedBox.shrink()));

    final a = WebSocketChannel.connect(Uri.parse('ws://localhost:8080'));
    final b = WebSocketChannel.connect(Uri.parse('ws://localhost:8080'));

    final aMessages = <Map<String, dynamic>>[];
    final bMessages = <Map<String, dynamic>>[];
    a.stream.listen((e) => aMessages.add(_decode(e)));
    b.stream.listen((e) => bMessages.add(_decode(e)));

    a.sink.add(jsonEncode({'v': 1, 'type': 'create_room'}));
    final created = await _waitFor(aMessages, (m) => m['type'] == 'room_created');
    final roomCode = created['roomCode'] as String;

    b.sink.add(jsonEncode({'v': 1, 'type': 'join_room', 'roomCode': roomCode}));
    await _waitFor(bMessages, (m) => m['type'] == 'room_joined');

    a.sink.add(jsonEncode({'v': 1, 'type': 'start_game'}));
    await _waitFor(aMessages, (m) => m['type'] == 'room_state' && m['phase'] == 'playing');
    await _waitFor(bMessages, (m) => m['type'] == 'room_state' && m['phase'] == 'playing');

    await Future<void>.delayed(const Duration(milliseconds: 700));
    final aStates = aMessages.where((m) => m['type'] == 'room_state' && m['phase'] == 'playing').toList();
    final bStates = bMessages.where((m) => m['type'] == 'room_state' && m['phase'] == 'playing').toList();
    expect(aStates, isNotEmpty);
    expect(bStates, isNotEmpty);

    final bByTick = <int, Map<String, dynamic>>{
      for (final s in bStates) (s['tick'] as num).toInt(): s,
    };
    Map<String, dynamic>? commonA;
    Map<String, dynamic>? commonB;
    for (final s in aStates) {
      final t = (s['tick'] as num).toInt();
      if (bByTick.containsKey(t)) {
        commonA = s;
        commonB = bByTick[t];
        break;
      }
    }
    expect(commonA, isNotNull, reason: 'expected at least one common tick snapshot');
    expect(commonB, isNotNull);
    expect(commonA!['phase'], commonB!['phase']);
    expect(commonA['tick'], commonB['tick']);
    expect((commonA['players'] as List).length, (commonB['players'] as List).length);
    expect(commonA, commonB);

    a.sink.add(jsonEncode({
      'v': 1,
      'type': 'input',
      'dx': 0.0,
      'dy': 0.0,
      'x': 9999.0,
      'y': 9999.0,
      'size': 999.0,
    }));
    await Future<void>.delayed(const Duration(milliseconds: 100));
    final latestA = aMessages.where((m) => m['type'] == 'room_state').last;
    for (final p in (latestA['players'] as List)) {
      final player = p as Map<String, dynamic>;
      expect((player['x'] as num).toDouble().abs() <= 1000, isTrue);
      expect((player['y'] as num).toDouble().abs() <= 1000, isTrue);
      expect((player['size'] as num).toDouble() < 999, isTrue);
    }

    a.sink.close();
    b.sink.close();
  });
}