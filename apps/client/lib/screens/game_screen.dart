import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flame/game.dart';

import '../game/big_fish_game.dart';
import '../models.dart';
import '../network/game_client.dart';

class GameScreen extends StatefulWidget {
  const GameScreen({super.key, required this.client});

  final GameClient client;

  @override
  State<GameScreen> createState() => _GameScreenState();
}

class _GameScreenState extends State<GameScreen> {
  late final BigFishGame _game;
  RoomState? _state;
  Timer? _inputTimer;
  double _dx = 0;
  double _dy = 0;
  int _sendCount = 0;
  String? _error;

  @override
  void initState() {
    super.initState();
    _game = BigFishGame();
    _state = widget.client.lastState;
    if (_state != null) _game.updateState(_state!);
    widget.client.states.listen((s) {
      if (!mounted) return;
      setState(() => _state = s);
      _game.updateState(s);
    });
    widget.client.errors.listen((e) {
      if (!mounted) return;
      setState(() => _error = e);
    });
    _inputTimer = Timer.periodic(const Duration(milliseconds: 33), (_) {
      widget.client.sendInput(_dx, _dy);
      if (mounted) setState(() => _sendCount++);
    });
  }

  @override
  void dispose() {
    _inputTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = _state;
    return Scaffold(
      body: Stack(
        children: [
          IgnorePointer(
            child: GameWidget(game: _game, behavior: HitTestBehavior.translucent),
          ),
          if (_state == null)
            const Center(
              child: Text('Loading game state...', style: TextStyle(color: Colors.white)),
            ),
          Positioned(
            top: 12,
            left: 12,
            child: Text(
              'Phase: ${s?.phase ?? ''}  Remaining: ${s?.remainingMs ?? 0}ms  input: ${_dx.toStringAsFixed(2)},${_dy.toStringAsFixed(2)} sent: $_sendCount',
              style: const TextStyle(color: Colors.white),
            ),
          ),
          Positioned(
            top: 12,
            right: 12,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                for (final p in s?.players ?? const [])
                  Text(
                    '${p.role}: size=${p.size.toStringAsFixed(1)} eaten=${p.fishEaten}',
                    style: const TextStyle(color: Colors.white),
                  ),
              ],
            ),
          ),
          Positioned(
            bottom: 24,
            left: 24,
            child: _Joystick(
              onChanged: (dx, dy) {
                _dx = dx;
                _dy = dy;
                _game.joystickDx = dx;
                _game.joystickDy = dy;
              },
            ),
          ),
          Positioned(
            bottom: 24,
            right: 24,
            child: ElevatedButton(
              onPressed: widget.client.sendBoost,
              child: const Text('Boost'),
            ),
          ),
          if (_error != null)
            Positioned(
              bottom: 8,
              left: 0,
              right: 0,
              child: Text(
                _error!,
                textAlign: TextAlign.center,
                style: const TextStyle(color: Colors.red),
              ),
            ),
        ],
      ),
    );
  }
}

class _Joystick extends StatefulWidget {
  const _Joystick({required this.onChanged});

  final void Function(double dx, double dy) onChanged;

  @override
  State<_Joystick> createState() => _JoystickState();
}

class _JoystickState extends State<_Joystick> {
  static const double _radius = 60;
  Offset _knob = Offset.zero;

  void _update(Offset localPosition) {
    final center = const Offset(_radius, _radius);
    var delta = localPosition - center;
    final distance = delta.distance;
    if (distance > _radius) {
      delta = delta / distance * _radius;
    }
    setState(() => _knob = delta);
    final dx = distance == 0 ? 0.0 : (delta.dx / _radius).clamp(-1.0, 1.0);
    final dy = distance == 0 ? 0.0 : (delta.dy / _radius).clamp(-1.0, 1.0);
    widget.onChanged(dx, dy);
  }

  @override
  Widget build(BuildContext context) {
    return Listener(
      onPointerDown: (details) => _update(details.localPosition),
      onPointerMove: (details) => _update(details.localPosition),
      onPointerUp: (_) {
        setState(() => _knob = Offset.zero);
        widget.onChanged(0, 0);
      },
      onPointerCancel: (_) {
        setState(() => _knob = Offset.zero);
        widget.onChanged(0, 0);
      },
      child: SizedBox(
        width: _radius * 2,
        height: _radius * 2,
        child: Stack(
          children: [
            Container(
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: Colors.white24,
                border: Border.all(color: Colors.white54),
              ),
            ),
            Center(
              child: Transform.translate(
                offset: _knob,
                child: Container(
                  width: 40,
                  height: 40,
                  decoration: const BoxDecoration(
                    shape: BoxShape.circle,
                    color: Colors.white70,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
