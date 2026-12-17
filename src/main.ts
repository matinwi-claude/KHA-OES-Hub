import '@fontsource-variable/inter';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import { initFires } from './fires';
import { initWeather } from './weather';
import { initSources } from './sources';
import { initTools } from './tools';
import { initSplitters } from './splitter';

initSplitters();
initTools();
initSources(); // subscribes to weather updates, so it goes before initWeather
initWeather();
initFires();
