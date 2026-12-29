import 'package:flutter/material.dart';
import 'package:flame/game.dart';

import '../models.dart';

class BigFishGame extends FlameGame {
  BigFishGame();

  RoomState? state;
  double joystickDx = 0;
  double joystickDy = 0;

  void updateState(RoomState newState) {
    state = newState;
  }

  @override
  Color backgroundColor() => const Color(0xFF0B3D91);

  @override
  void render(Canvas canvas) {
    super.render(canvas);
    final s = state;
    if (s == null) {
      return;
    }
    final scaleX = size.x / s.width;
    final scaleY = size.y / s.height;

    final fishPaint = Paint()..color = Colors.lightGreenAccent;
    for (final f in s.fish) {
      canvas.drawCircle(
        Offset(f.x * scaleX, f.y * scaleY),
        6,
        fishPaint,
      );
    }

    final itemPaint = Paint()..color = Colors.amber;
    for (final it in s.items) {
      canvas.drawCircle(
        Offset(it.x * scaleX, it.y * scaleY),
        8,
        itemPaint,
      );
    }

    for (final p in s.players) {
      final paint = Paint()
        ..color = p.role == 'host' ? Colors.orange : Colors.purple;
      final radius = (8 + p.size * 4).clamp(8, 60).toDouble();
      canvas.drawCircle(
        Offset(p.x * scaleX, p.y * scaleY),
        radius,
        paint,
      );
    }
  }
}

