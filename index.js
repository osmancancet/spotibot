/**
 * @format
 * SpotiBot - React Native entry point (tek ekran: Spotify giriş WebView → Session)
 */
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => App);
