/* Add the Capgo Social Login activity-result bridge after `cap add android`.
   Capacitor 6 generates Kotlin MainActivity files; older projects may use Java.
   Safe to run repeatedly and preserves the existing activity implementation. */
const fs = require('fs');
const path = require('path');
const androidRoot = path.resolve(__dirname, '..');
const sourceRoot = path.join(androidRoot, 'app', 'src', 'main');

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(file);
    return entry.isFile() && /^MainActivity\\.(java|kt)$/.test(entry.name) ? [file] : [];
  });
}

const files = walk(sourceRoot);
if (!files.length) {
  console.error('MainActivity.java یا MainActivity.kt در app/src/main پیدا نشد؛ پروژه اندروید ساخته نشده است.');
  process.exit(1);
}
if (files.length > 1) {
  console.error('بیش از یک MainActivity پیدا شد؛ تغییری انجام نشد:', files.map(file => path.relative(androidRoot, file)).join(', '));
  process.exit(1);
}

const file = files[0];
let source = fs.readFileSync(file, 'utf8');
if (source.includes('ModifiedMainActivityForSocialLoginPlugin')) {
  console.log('Social Login activity bridge already configured:', path.relative(androidRoot, file));
  process.exit(0);
}

const java = file.endsWith('.java');
if (java) {
  const imports = [
    'import android.content.Intent;',
    'import android.util.Log;',
    'import com.getcapacitor.Plugin;',
    'import com.getcapacitor.PluginHandle;',
    'import ee.forgr.capacitor.social.login.GoogleProvider;',
    'import ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin;',
    'import ee.forgr.capacitor.social.login.SocialLoginPlugin;'
  ];
  const packageEnd = source.match(/^package\\s+[^;]+;\\s*/m);
  if (!packageEnd) {
    console.error('اعلان package در MainActivity.java پیدا نشد؛ فایل بدون تغییر باقی ماند:', file);
    process.exit(1);
  }
  const at = packageEnd.index + packageEnd[0].length;
  source = source.slice(0, at) + '\\n' + imports.join('\\n') + '\\n' + source.slice(at);

  const classPattern = /public\\s+class\\s+MainActivity\\s+extends\\s+BridgeActivity(\\s*\\{)/;
  if (!classPattern.test(source)) {
    console.error('ساختار کلاس MainActivity.java ناشناخته است؛ فایل بدون تغییر باقی ماند:', file);
    process.exit(1);
  }
  source = source.replace(classPattern, 'public class MainActivity extends BridgeActivity implements ModifiedMainActivityForSocialLoginPlugin {');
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
} else {
  const imports = [
    'import android.content.Intent',
    'import android.util.Log',
    'com.getcapacitor.Plugin',
    'com.getcapacitor.PluginHandle',
    'ee.forgr.capacitor.social.login.GoogleProvider',
    'ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin',
    'ee.forgr.capacitor.social.login.SocialLoginPlugin'
  ];
  const packageLine = source.match(/^package\\s+[^\\r\\n]+/m);
  if (!packageLine) {
    console.error('package declaration in MainActivity.kt was not found; file left unchanged:', file);
    process.exit(1);
  }
  const at = packageLine.index + packageLine[0].length;
  source = source.slice(0, at) + '\\n\\n' + imports.join('\\n') + source.slice(at);

  const classPattern = /class\\s+MainActivity\\s*:\\s*BridgeActivity\\s*\\(\\s*\\)/;
  if (!classPattern.test(source)) {
    console.error('Unrecognized MainActivity.kt class declaration; file left unchanged:', file);
    process.exit(1);
  }
  source = source.replace(classPattern, 'class MainActivity : BridgeActivity(), ModifiedMainActivityForSocialLoginPlugin');
  const close = source.lastIndexOf('}');
  if (close < 0) throw new Error('MainActivity.kt class body not found');
  const methods = `
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode >= GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MIN
            && requestCode < GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MAX) {
            val handle = bridge.getPlugin("SocialLogin")
            if (handle == null) {
                Log.i("Google Activity Result", "SocialLogin plugin handle is null")
                return
            }
            val plugin = handle.instance
            if (plugin is SocialLoginPlugin) {
                plugin.handleGoogleLoginIntent(requestCode, data)
            }
        }
    }

    override fun IHaveModifiedTheMainActivityForTheUseWithSocialLoginPlugin() {}
`;
  source = source.slice(0, close) + methods + source.slice(close);
}

fs.writeFileSync(file, source);
console.log('Social Login activity bridge configured:', path.relative(androidRoot, file));
