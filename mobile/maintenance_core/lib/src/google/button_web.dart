import 'package:google_sign_in_web/web_only.dart' as web;
import 'package:material_ui/material_ui.dart';

/// في المتصفح جوجل بتشترط زرارها الجاهز
Widget webGoogleButton() => Directionality(
      textDirection: TextDirection.ltr,
      child: SizedBox(
      height: 44,
      width: double.infinity,
      child: web.renderButton(
        configuration: web.GSIButtonConfiguration(
          text: web.GSIButtonText.continueWith,
          shape: web.GSIButtonShape.pill,
          size: web.GSIButtonSize.large,
          locale: 'ar',
          minimumWidth: 280,
        ),
      ),
    ),
    );
