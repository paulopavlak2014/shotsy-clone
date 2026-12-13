#!/usr/bin/env node
/**
 * Configura a assinatura do APK para o build de CI.
 *
 * Com os secrets abaixo definidos, usa o seu keystore oficial (recomendado:
 * permite atualizar o app instalado sem desinstalar):
 *   ANDROID_KEYSTORE_BASE64   base64 do arquivo .keystore/.jks
 *   ANDROID_KEYSTORE_PASSWORD senha do keystore
 *   ANDROID_KEY_ALIAS         apelido da chave
 *   ANDROID_KEY_PASSWORD      senha da chave
 *
 * Sem secrets, gera um keystore efêmero — o APK instala normalmente, mas cada
 * build tem uma assinatura diferente.
 *
 * Uso: node .github/scripts/setup-android-signing.js
 */
'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const ANDROID_DIR = path.join(ROOT, 'android');
const APP_DIR = path.join(ANDROID_DIR, 'app');
const KEYSTORE = path.join(ANDROID_DIR, 'ci.keystore');
const PROPS_FILE = path.join(ANDROID_DIR, 'keystore.properties');
const GRADLE_FILE = path.join(APP_DIR, 'build.gradle');

const MARKER_START = '// --- Assinatura de CI (gerado por .github/scripts/setup-android-signing.js) ---';
const MARKER_END = '// --- fim assinatura de CI ---';

function fail(message) {
  console.error(`ERRO: ${message}`);
  process.exit(1);
}

function generateKeystore(alias, storePass, keyPass) {
  if (fs.existsSync(KEYSTORE)) fs.rmSync(KEYSTORE);
  execFileSync(
    'keytool',
    [
      '-genkeypair',
      '-v',
      '-keystore', KEYSTORE,
      '-alias', alias,
      '-keyalg', 'RSA',
      '-keysize', '2048',
      '-validity', '10000',
      '-storepass', storePass,
      '-keypass', keyPass,
      '-dname', 'CN=Shotsy, OU=App, O=Shotsy, L=Sao Paulo, ST=Sao Paulo, C=BR',
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] }
  );
}

function main() {
  if (!fs.existsSync(APP_DIR)) {
    fail('android/app não existe. Rode antes: npx expo prebuild --platform android');
  }

  let alias;
  let storePass;
  let keyPass;

  const fromSecrets = process.env.ANDROID_KEYSTORE_BASE64;
  if (fromSecrets) {
    console.log('==> Usando keystore fornecido via secrets');
    fs.writeFileSync(KEYSTORE, Buffer.from(fromSecrets, 'base64'));
    alias = process.env.ANDROID_KEY_ALIAS || 'upload';
    storePass = process.env.ANDROID_KEYSTORE_PASSWORD;
    if (!storePass) fail('Defina ANDROID_KEYSTORE_PASSWORD quando usar ANDROID_KEYSTORE_BASE64');
    keyPass = process.env.ANDROID_KEY_PASSWORD || storePass;
  } else {
    console.log('==> Nenhum keystore configurado; gerando keystore efêmero');
    alias = 'ci';
    storePass = `shotsy-ci-${Date.now()}`;
    keyPass = storePass;
    try {
      generateKeystore(alias, storePass, keyPass);
    } catch (error) {
      fail(`não foi possível gerar o keystore (keytool disponível?): ${error.message}`);
    }
  }

  if (!fs.existsSync(KEYSTORE)) fail('keystore não foi criado');

  // As senhas ficam apenas neste arquivo local, que está no .gitignore.
  fs.writeFileSync(
    PROPS_FILE,
    [
      `CI_KEYSTORE_FILE=${KEYSTORE.replace(/\\/g, '/')}`,
      `CI_KEY_ALIAS=${alias}`,
      `CI_KEYSTORE_PASSWORD=${storePass}`,
      `CI_KEY_PASSWORD=${keyPass}`,
      '',
    ].join('\n'),
    'utf8'
  );
  console.log('==> android/keystore.properties gerado (senhas não são impressas)');

  const gradle = fs.readFileSync(GRADLE_FILE, 'utf8');
  const clean = gradle.includes(MARKER_START)
    ? gradle.slice(0, gradle.indexOf(MARKER_START)).trimEnd()
    : gradle.trimEnd();

  // Múltiplos blocos android { ... } são mesclados pelo Gradle, então o bloco
  // abaixo adiciona apenas a configuração de assinatura sem tocar no restante.
  const block = `
${MARKER_START}
android {
    signingConfigs {
        ciRelease {
            def props = new Properties()
            def propsFile = file('../keystore.properties')
            if (propsFile.exists()) {
                propsFile.withInputStream { props.load(it) }
            }
            storeFile file(props.getProperty('CI_KEYSTORE_FILE', '../ci.keystore'))
            storePassword props.getProperty('CI_KEYSTORE_PASSWORD', '')
            keyAlias props.getProperty('CI_KEY_ALIAS', 'ci')
            keyPassword props.getProperty('CI_KEY_PASSWORD', '')
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.ciRelease
        }
    }
}
${MARKER_END}
`;

  fs.writeFileSync(GRADLE_FILE, clean + '\n' + block, 'utf8');
  console.log('==> Assinatura configurada em android/app/build.gradle');
}

main();
