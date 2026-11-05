import './ui/theme.css';
import { registerServiceWorker } from './ui/offline';
import { startRouter } from './ui/router';
import { homeScreen } from './ui/screens/home';
import { prepareScreen } from './ui/screens/prepare';
import { translationScreen } from './ui/screens/translation';

startRouter(document.getElementById('app')!, {
  home: homeScreen,
  prepare: prepareScreen,
  translation: translationScreen,
});

registerServiceWorker();
