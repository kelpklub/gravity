// Each mode owns its canvas, input handlers and simulation lifetime.
if (new URLSearchParams(location.search).get('mode') === 'lab') {
  void import('./main');
} else {
  void import('./flight/game');
}
