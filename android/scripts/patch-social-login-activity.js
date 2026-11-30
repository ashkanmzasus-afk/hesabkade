/* Add the Capgo Social Login activity-result bridge after `cap add android`.
   Safe to run repeatedly; it does not replace user code. */
const fs = require('fs');
const path = require('path');
const androidRoot = path.resolve(__dirname, '..');
const javaRoot = path.join(androidRoot, 'app', 'src', 'main', 'java');
function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : (e.isFile() && e.name === 'MainActivity.java' ? [p] : []);
  });
}
const files = walk(javaRoot);
if (!files.length) {
  console.error('MainActivity.java پیدا نشد. ابتدا npm run android:add را اجرا کنید.');
  process.exit(1);
}
const file = files[0];
let source = fs.readFileSync(file, 'utf8');
if (source.includes('ModifiedMainActivityForSocialLoginPlugin')) {
  console.log('Social Login activity bridge already configured:', path.relative(androidRoot, file));
  process.exit(0);
}
const imports = [
  'import android.content.Intent;',
  'import android.util.Log;',
  'import com.getcapacitor.Plugin;',
  'import com.getcapacitor.PluginHandle;',
  'import ee.forgr.capacitor.social.login.GoogleProvider;',
  'import ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin;',
  'import ee.forgr.capacitor.social.login.SocialLoginPlugin;'
];
const packageEnd = source.match(/^package\s+[^;]+;\s*/m);
if (packageEnd) {
  const at = packageEnd.index + packageEnd[0].length;
  source = source.slice(0, at) + '\n' + imports.join('\n') + '\n' + source.slice(at);
} else {
  source = imports.join('\n') + '\n' + source;
}
const classPattern = /public\s+class\s+MainActivity\s+extends\s+BridgeActivity(\s*\{)/;
if (!classPattern.test(source)) {
  console.error('ساختار کلاس MainActivity ناشناخته است؛ فایل بدون تغییر باقی ماند:', file);
  process.exit(1);
}
source = source.replace(classPattern, 'public class MainActivity extends BridgeActivity implements ModifiedMainActivityForSocialLoginPlugin$1');
source = source.replace('ModifiedMainActivityForSocialLoginPlugin$1', 'ModifiedMainActivityForSocialLoginPlugin {');
const close = source.lastIndexOf('}');
if (close < 0) throw new Error('پایان کلاس MainActivity پیدا نشد');
const methods = `
    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode >= GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MIN
                && requestCode < GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MAX) {
            PluginHandle handle = getBridge().getPlugin("SocialLogin");
            if (handle == null) {
                Log.i("Google Activity Result", "SocialLogin plugin handle is null");
                return;
            }
            Plugin plugin = handle.getInstance();
            if (plugin instanceof SocialLoginPlugin) {
                ((SocialLoginPlugin) plugin).handleGoogleLoginIntent(requestCode, data);
            }
        }
    }

    @Override
    public void IHaveModifiedTheMainActivityForTheUseWithSocialLoginPlugin() {}
`;
source = source.slice(0, close) + methods + source.slice(close);
fs.writeFileSync(file, source);
console.log('Social Login activity bridge configured:', path.relative(androidRoot, file));
