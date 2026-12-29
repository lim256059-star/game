import 'package:flutter/material.dart';

import '../network/game_client.dart';
import 'lobby_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.client});

  final GameClient client;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final _codeController = TextEditingController();
  final _urlController = TextEditingController(text: 'ws://localhost:8080');
  String? _status;

  @override
  void initState() {
    super.initState();
    widget.client.connect();
    widget.client.messages.listen((msg) {
      final type = msg['type']?.toString();
      if (type == 'room_created' || type == 'room_joined') {
        if (!mounted) return;
        Navigator.of(context).push(
          MaterialPageRoute(
            builder: (_) => LobbyScreen(client: widget.client),
          ),
        );
      }
    });
    widget.client.errors.listen((e) {
      if (!mounted) return;
      setState(() => _status = e);
    });
  }

  @override
  void dispose() {
    _codeController.dispose();
    _urlController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Big Fish Eats Small Fish',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 28, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 24),
              TextField(
                controller: _urlController,
                decoration: const InputDecoration(labelText: 'Server URL'),
                onChanged: (v) => widget.client.serverUrl = v,
              ),
              const SizedBox(height: 16),
              ElevatedButton(
                onPressed: () async {
                  widget.client.serverUrl = _urlController.text;
                  await widget.client.connect();
                  widget.client.createRoom();
                },
                child: const Text('Create Room'),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _codeController,
                decoration: const InputDecoration(labelText: 'Room Code'),
                textCapitalization: TextCapitalization.characters,
              ),
              ElevatedButton(
                onPressed: () async {
                  widget.client.serverUrl = _urlController.text;
                  await widget.client.connect();
                  widget.client.joinRoom(_codeController.text);
                },
                child: const Text('Join Room'),
              ),
              if (_status != null) ...[
                const SizedBox(height: 16),
                Text(_status!, style: const TextStyle(color: Colors.red)),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
