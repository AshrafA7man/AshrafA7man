import 'package:material_ui/material_ui.dart';

/// نوع الجهاز: ماكينة تصوير / طابعة / مالتي فانكشن
const machineKinds = ['COPIER', 'PRINTER', 'MULTIFUNCTION'];
const machineKindLabel = {'COPIER': 'ماكينة تصوير', 'PRINTER': 'طابعة', 'MULTIFUNCTION': 'مالتي فانكشن'};
const machineKindHint = {'COPIER': 'فوتوكوبي - تصوير مستندات', 'PRINTER': 'طباعة من الكمبيوتر', 'MULTIFUNCTION': 'طباعة + تصوير + سكانر'};

/// أيقونة نوع الجهاز (نفس رسمة لوحة التحكم). من غير نوع = طابعة بلون باهت
class MachineKindIcon extends StatelessWidget {
  const MachineKindIcon(this.kind, {super.key, this.size = 24, this.color});
  final String? kind;
  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = color ?? IconTheme.of(context).color ?? Colors.black87;
    return Semantics(
      label: machineKindLabel[kind],
      child: CustomPaint(size: Size.square(size), painter: _KindPainter(kind, kind == null && color == null ? c.withValues(alpha: .35) : c)),
    );
  }
}

class _KindPainter extends CustomPainter {
  _KindPainter(this.kind, this.color);
  final String? kind;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24);
    final p = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.8
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    void line(double x1, double y1, double x2, double y2) => canvas.drawLine(Offset(x1, y1), Offset(x2, y2), p);
    // جسم الطابعة: من فوق عند top لحد 18، بحواف مدورة والنص اللي تحت فاضي للورقة
    Path body(double top) => Path()
      ..moveTo(6, 18)
      ..lineTo(4, 18)
      ..arcToPoint(const Offset(2, 16), radius: const Radius.circular(2))
      ..lineTo(2, top + 2)
      ..arcToPoint(Offset(4, top), radius: const Radius.circular(2))
      ..lineTo(20, top)
      ..arcToPoint(Offset(22, top + 2), radius: const Radius.circular(2))
      ..lineTo(22, 16)
      ..arcToPoint(const Offset(20, 18), radius: const Radius.circular(2))
      ..lineTo(18, 18);
    switch (kind) {
      case 'COPIER':
        canvas.drawRect(const Rect.fromLTWH(3, 3.5, 18, 3), p);
        canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(4, 6.5, 16, 15), const Radius.circular(1.5)), p);
        line(4, 11.5, 20, 11.5);
        line(4, 16.5, 20, 16.5);
        line(10, 14, 14, 14);
        line(10, 19, 14, 19);
        line(14.5, 9, 17.5, 9);
      case 'MULTIFUNCTION':
        canvas.drawRRect(RRect.fromRectAndCorners(const Rect.fromLTWH(3, 2.5, 18, 3.5), topLeft: const Radius.circular(1), topRight: const Radius.circular(1)), p);
        canvas.drawPath(body(8), p);
        canvas.drawRect(const Rect.fromLTWH(6, 14.5, 12, 7), p);
        line(17.5, 11, 18, 11);
      default:
        canvas.drawPath(Path()..moveTo(6, 9)..lineTo(6, 3)..lineTo(18, 3)..lineTo(18, 9), p);
        canvas.drawPath(body(9), p);
        canvas.drawRect(const Rect.fromLTWH(6, 14, 12, 8), p);
    }
  }

  @override
  bool shouldRepaint(_KindPainter old) => old.kind != kind || old.color != color;
}

/// اختيار نوع الجهاز: 3 كروت بأيقونات
class MachineKindPicker extends StatelessWidget {
  const MachineKindPicker({super.key, required this.value, required this.onChanged, this.error = false});
  final String? value;
  final ValueChanged<String> onChanged;
  final bool error;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const Text('نوع الجهاز *', style: TextStyle(fontWeight: FontWeight.bold)),
      const SizedBox(height: 8),
      Row(children: [
        for (final k in machineKinds) ...[
          if (k != machineKinds.first) const SizedBox(width: 8),
          Expanded(
            child: Semantics(
              selected: value == k,
              button: true,
              child: Material(
                color: value == k ? scheme.primaryContainer : scheme.surface,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                  side: BorderSide(color: value == k ? scheme.primary : (error ? scheme.error : Colors.grey.shade300), width: value == k ? 2 : 1),
                ),
                child: InkWell(
                  borderRadius: BorderRadius.circular(14),
                  onTap: () => onChanged(k),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
                    child: Column(children: [
                      MachineKindIcon(k, size: 34, color: value == k ? scheme.primary : Colors.grey.shade700),
                      const SizedBox(height: 6),
                      Text(machineKindLabel[k]!, textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: value == k ? scheme.primary : null)),
                      const SizedBox(height: 2),
                      Text(machineKindHint[k]!, textAlign: TextAlign.center, style: TextStyle(fontSize: 10.5, color: Colors.grey.shade600, height: 1.2)),
                    ]),
                  ),
                ),
              ),
            ),
          ),
        ],
      ]),
      if (error) Padding(padding: const EdgeInsets.only(top: 6), child: Text('اختار نوع الجهاز', style: TextStyle(color: scheme.error, fontSize: 12))),
    ]);
  }
}
