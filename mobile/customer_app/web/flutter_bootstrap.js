{{flutter_js}}
{{flutter_build_config}}
// CanvasKit من السيرفر نفسه (مش من CDN) عشان التطبيق يفتح من غير نت بعد أول مرة
_flutter.loader.load({
  config: { canvasKitBaseUrl: 'canvaskit/' },
  onEntrypointLoaded: async (engineInitializer) => {
    const appRunner = await engineInitializer.initializeEngine();
    await appRunner.runApp();
    const boot = document.getElementById('boot');
    if (boot) boot.remove();
  },
});
