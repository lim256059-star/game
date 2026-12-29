import 'package:flutter_test/flutter_test.dart';

import 'package:bigfish_app/main.dart';

void main() {
  testWidgets('app builds home screen', (WidgetTester tester) async {
    await tester.pumpWidget(const BigFishApp());
    await tester.pumpAndSettle(const Duration(milliseconds: 100));
    expect(find.text('Big Fish Eats Small Fish'), findsOneWidget);
  });
}

