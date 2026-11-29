import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../format.dart';
import '../labels.dart';

/// سجل أحداث البلاغ
class TicketTimeline extends StatelessWidget {
  const TicketTimeline(this.events, {super.key});
  final List<Json> events;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        for (final (i, e) in events.indexed)
          IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Column(children: [
                Container(width: 12, height: 12, margin: const EdgeInsets.only(top: 4), decoration: BoxDecoration(color: ticketStatusColor[e['toStatus']] ?? Colors.blue, shape: BoxShape.circle)),
                if (i < events.length - 1) Expanded(child: Container(width: 2, color: Colors.grey.shade300)),
              ]),
              const SizedBox(width: 12),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(bottom: 14),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text.rich(TextSpan(children: [
                      TextSpan(text: e.obj('actor')?.str('name') ?? '', style: const TextStyle(fontWeight: FontWeight.bold)),
                      if (e['fromStatus'] != e['toStatus'] && e['toStatus'] != null) TextSpan(text: '  ←  ${ticketStatusLabel[e['toStatus']] ?? ''}'),
                    ])),
                    if (e.str('note').isNotEmpty) Text(e.str('note'), style: TextStyle(color: Colors.grey.shade700)),
                    Text(dateTimeFmt(e['createdAt']), style: const TextStyle(fontSize: 11, color: Colors.grey)),
                  ]),
                ),
              ),
            ]),
          ),
      ],
    );
  }
}
