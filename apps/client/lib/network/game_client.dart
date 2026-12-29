import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:web_socket_channel/web_socket_channel.dart';

import '../models.dart';

class GameClient {
  GameClient({this.serverUrl = 'ws://localhost:8080'});

  String serverUrl;

  WebSocketChannel? _channel;
  final _messages = StreamController<Map<String, dynamic>>.broadcast();
  final _states = StreamController<RoomState>.broadcast();
  final _errors = StreamController<String>.broadcast();
  final _connection = StreamController<bool>.broadcast();
  Timer? _heartbeat;
  RoomState? _lastState;
  RoomState? get lastState => _lastState;

  Stream<Map<String, dynamic>> get messages => _messages.stream;
  Stream<RoomState> get states => _states.stream;
  Stream<String> get errors => _errors.stream;
  Stream<bool> get connection => _connection.stream;

  bool get isConnected => _channel != null;

  String? roomCode;
  String? sessionToken;
  String? playerId;
  String? role;

  Future<void> connect() async {
    _heartbeat?.cancel();
    _heartbeat = null;
    var url = serverUrl.trim().replaceAll('：', ':');
    if (url.isEmpty) url = 'ws://localhost:8080';
    if (!url.startsWith('ws://') && !url.startsWith('wss://')) url = 'ws://$url';
    serverUrl = url;
    try {
      await _channel?.sink.close();
      _channel = WebSocketChannel.connect(Uri.parse(serverUrl));
      _channel!.stream.listen(
        (event) {
          _connection.add(true);
          _handleMessage(event);
        },
        onError: (Object e) {
          _connection.add(false);
          _errors.add(e.toString());
        },
        onDone: () {
          _connection.add(false);
        },
        cancelOnError: false,
      );
      await _channel!.ready;
      _connection.add(true);
      _heartbeat = Timer.periodic(const Duration(seconds: 3), (_) {
        if (_channel != null) send({'type': 'ping'});
      });
    } catch (e) {
      _heartbeat?.cancel();
      _heartbeat = null;
      _errors.add(e.toString());
      _connection.add(false);
    }
  }

  void _handleMessage(dynamic event) {
    try {
      final decoded = jsonDecode(event as String);
      if (decoded is! Map) return;
      final msg = decoded.cast<String, dynamic>();
      final type = msg['type']?.toString();
      if (type == 'room_state') {
        final state = RoomState.tryParse(msg);
        if (state != null) { _lastState = state; _states.add(state); }
      } else if (type == 'error') {
        _errors.add(msg['code']?.toString() ?? 'ERROR');
      } else {
        _messages.add(msg);
        if (type == 'room_created' || type == 'room_joined') {
          roomCode = msg['roomCode']?.toString() ?? roomCode;
          sessionToken = msg['sessionToken']?.toString() ?? sessionToken;
          playerId = msg['playerId']?.toString() ?? playerId;
          role = msg['role']?.toString() ?? role;
        }
      }
    } catch (e) {
      _errors.add('INVALID_MESSAGE');
    }
  }

  void send(Map<String, dynamic> msg) {
    msg.putIfAbsent('v', () => 1);
    _channel?.sink.add(jsonEncode(msg));
  }

  void createRoom() => send({'type': 'create_room'});

  void joinRoom(String code) =>
      send({'type': 'join_room', 'roomCode': code.trim().toUpperCase()});

  void reconnect(String code, String token) =>
      send({'type': 'reconnect', 'roomCode': code, 'sessionToken': token});

  void startGame() => send({'type': 'start_game'});

  void sendInput(double dx, double dy) {
    final len = (dx * dx + dy * dy);
    if (len > 1) {
      final scale = 1 / (len == 0 ? 1 : math.sqrt(len));
      dx *= scale;
      dy *= scale;
    }
    send({'type': 'input', 'dx': dx, 'dy': dy});
  }

  void sendBoost() => send({'type': 'boost'});

  void leaveRoom() => send({'type': 'leave_room'});

  void ping() => send({'type': 'ping'});

  void dispose() {
    _heartbeat?.cancel();
    _heartbeat = null;
    _channel?.sink.close();
    _channel = null;
    _messages.close();
    _states.close();
    _errors.close();
    _connection.close();
  }

}



