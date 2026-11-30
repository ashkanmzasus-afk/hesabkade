// Configure the generated Capacitor Android project to sign release builds from CI secrets.
const fs = require('fs');
const path = require('path');

const gradleFile = path.resolve(__dirname, '..', 'android', 'app', 'build.gradle');
if (!fs.existsSync(gradleFile)) {
  throw new Error('Generated Android project not found; run npm run android:add first.');
}

let gradle = fs.readFileSync(gradleFile, 'utf8');
if (!gradle.includes('productionRelease')) {
  const androidBlock = /android\s*\{/;
  if (!androidBlock.test(gradle)) throw new Error('Android Gradle block not found.');
  const signing = `android {
    signingConfigs {
        productionRelease {
            storeFile file(System.getenv('ANDROID_KEYSTORE_PATH'))
            storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
            keyAlias System.getenv('ANDROID_KEY_ALIAS')
            keyPassword System.getenv('ANDROID_KEY_PASSWORD')
        }
    }
`;
  gradle = gradle.replace(androidBlock, signing);
}

if (!gradle.includes('signingConfig signingConfigs.productionRelease')) {
  const releaseBlock = /(buildTypes\s*\{\s*release\s*\{)/;
  if (!releaseBlock.test(gradle)) throw new Error('Release build type not found.');
  gradle = gradle.replace(releaseBlock, '$1\n            signingConfig signingConfigs.productionRelease');
}

fs.writeFileSync(gradleFile, gradle);
console.log('Production release signing configured from environment secrets.');
