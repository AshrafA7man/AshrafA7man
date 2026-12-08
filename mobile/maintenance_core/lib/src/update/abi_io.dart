import 'dart:ffi' show Abi;
import 'dart:io' show Platform;

bool get isArm32 => Abi.current() == Abi.androidArm;
bool get isAndroidDevice => Platform.isAndroid;
