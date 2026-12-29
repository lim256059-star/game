import 'dart:convert';

class BoostState {
  BoostState({
    required this.active,
    required this.remainingMs,
    required this.cooldownMs,
  });

  final bool active;
  final int remainingMs;
  final int cooldownMs;

  factory BoostState.fromJson(Map<String, dynamic> json) {
    return BoostState(
      active: json['active'] == true,
      remainingMs: (json['remainingMs'] as num?)?.toInt() ?? 0,
      cooldownMs: (json['cooldownMs'] as num?)?.toInt() ?? 0,
    );
  }
}

class PlayerState {
  PlayerState({
    required this.id,
    required this.role,
    required this.x,
    required this.y,
    required this.size,
    required this.fishEaten,
    required this.connected,
    required this.boost,
  });

  final String id;
  final String role;
  final double x;
  final double y;
  final double size;
  final int fishEaten;
  final bool connected;
  final BoostState boost;

  factory PlayerState.fromJson(Map<String, dynamic> json) {
    return PlayerState(
      id: json['id']?.toString() ?? '',
      role: json['role']?.toString() ?? '',
      x: (json['x'] as num?)?.toDouble() ?? 0,
      y: (json['y'] as num?)?.toDouble() ?? 0,
      size: (json['size'] as num?)?.toDouble() ?? 1,
      fishEaten: (json['fishEaten'] as num?)?.toInt() ?? 0,
      connected: json['connected'] == true,
      boost: BoostState.fromJson(
        (json['boost'] as Map?)?.cast<String, dynamic>() ?? const {},
      ),
    );
  }
}

class FishState {
  FishState({required this.id, required this.x, required this.y});

  final String id;
  final double x;
  final double y;

  factory FishState.fromJson(Map<String, dynamic> json) {
    return FishState(
      id: json['id']?.toString() ?? '',
      x: (json['x'] as num?)?.toDouble() ?? 0,
      y: (json['y'] as num?)?.toDouble() ?? 0,
    );
  }
}

class ItemState {
  ItemState({
    required this.id,
    required this.x,
    required this.y,
    required this.type,
  });

  final String id;
  final double x;
  final double y;
  final String type;

  factory ItemState.fromJson(Map<String, dynamic> json) {
    return ItemState(
      id: json['id']?.toString() ?? '',
      x: (json['x'] as num?)?.toDouble() ?? 0,
      y: (json['y'] as num?)?.toDouble() ?? 0,
      type: json['type']?.toString() ?? 'cooldown',
    );
  }
}

class RoomState {
  RoomState({
    required this.v,
    required this.type,
    required this.tick,
    required this.serverTimeMs,
    required this.phase,
    required this.roomCode,
    required this.width,
    required this.height,
    required this.remainingMs,
    required this.reconnectDeadlineMs,
    required this.players,
    required this.fish,
    required this.items,
  });

  final int v;
  final String type;
  final int tick;
  final int serverTimeMs;
  final String phase;
  final String roomCode;
  final int width;
  final int height;
  final int remainingMs;
  final int? reconnectDeadlineMs;
  final List<PlayerState> players;
  final List<FishState> fish;
  final List<ItemState> items;

  bool get isWaiting => phase == 'waiting';
  bool get isPlaying => phase == 'playing';
  bool get isPaused => phase == 'paused';
  bool get isEnded => phase == 'ended';

  factory RoomState.fromJson(Map<String, dynamic> json) {
    final world = (json['world'] as Map?)?.cast<String, dynamic>() ?? const {};
    return RoomState(
      v: (json['v'] as num?)?.toInt() ?? 1,
      type: json['type']?.toString() ?? 'room_state',
      tick: (json['tick'] as num?)?.toInt() ?? 0,
      serverTimeMs: (json['serverTimeMs'] as num?)?.toInt() ?? 0,
      phase: json['phase']?.toString() ?? 'waiting',
      roomCode: json['roomCode']?.toString() ?? '',
      width: (world['width'] as num?)?.toInt() ?? 1000,
      height: (world['height'] as num?)?.toInt() ?? 1000,
      remainingMs: (json['remainingMs'] as num?)?.toInt() ?? 0,
      reconnectDeadlineMs: (json['reconnectDeadlineMs'] as num?)?.toInt(),
      players: ((json['players'] as List?) ?? const [])
          .map((e) => PlayerState.fromJson((e as Map).cast<String, dynamic>()))
          .toList(),
      fish: ((json['fish'] as List?) ?? const [])
          .map((e) => FishState.fromJson((e as Map).cast<String, dynamic>()))
          .toList(),
      items: ((json['items'] as List?) ?? const [])
          .map((e) => ItemState.fromJson((e as Map).cast<String, dynamic>()))
          .toList(),
    );
  }

  static RoomState? tryParse(dynamic raw) {
    try {
      final decoded = raw is String ? jsonDecode(raw) : raw;
      if (decoded is Map && decoded['type'] == 'room_state') {
        return RoomState.fromJson(decoded.cast<String, dynamic>());
      }
    } catch (_) {}
    return null;
  }
}
