import './ui/theme.css';
import { startRouter } from './ui/router';
import { homeScreen } from './ui/screens/home';
import { prepareScreen, translationScreen } from './ui/screens/stubs';

startRouter(document.getElementById('app')!, {
  home: homeScreen,
  prepare: prepareScreen,
  translation: translationScreen,
});
