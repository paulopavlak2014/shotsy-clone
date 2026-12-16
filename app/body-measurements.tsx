import { Redirect } from 'expo-router';

/** Rota antiga mantida por compatibilidade: a tela agora é /measurements. */
export default function BodyMeasurementsRedirect() {
  return <Redirect href="/measurements" />;
}
