import 'package:flutter/material.dart';

import '../models.dart';
import '../network/game_client.dart';
import 'game_screen.dart';

class LobbyScreen extends StatefulWidget {
  const LobbyScreen({super.key, required this.client});

  final GameClient client;

  @override
  State<LobbyScreen> createState() => _LobbyScreenState();
}

class _LobbyScreenState extends State<LobbyScreen> {
  RoomState? state;
  String? error;

  @override
  void initState() {
    super.initState();
    widget.client.states.listen((s) {
      if (!mounted) return;
      setState(() => state = s);
      if (s.isPlaying) {
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(builder: (_) => GameScreen(client: widget.client)),
        );
      }
    });
    widget.client.errors.listen((e) {
      if (!mounted) return;
      setState(() => error = e);
    });
  }

  @override
  Widget build(BuildContext context) {
    final s = state;
    final isHost = widget.client.role == 'host';
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text('Room: ${widget.client.roomCode ?? ''}',
                  style: const TextStyle(fontSize: 24)),
              const SizedBox(height: 12),
              Text('Players: ${s?.players.length ?? 0}/2'),
              const SizedBox(height: 12),
              if (isHost && (s?.players.length ?? 0) >= 2)
                ElevatedButton(
                  onPressed: widget.client.startGame,
                  child: const Text('Start'),
                ),
              if (error != null) ...[
                const SizedBox(height: 12),
                Text(error!, style: const TextStyle(color: Colors.red)),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
