import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en';
import kn from './kn';

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, kn: { translation: kn } },
  lng: localStorage.getItem('aih-lang') || 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;
