package io.github.bikenavi.app;

import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 他のアプリ(Googleマップなど)から「共有」で送られた文章を受け取り、アプリの画面側に渡す。
 * 画面側は getPending() で取り出す。アプリ起動中に届いた場合は "shared" イベントで知らせる。
 */
@CapacitorPlugin(name = "ShareIn")
public class ShareInPlugin extends Plugin {

    private JSObject pending = null;

    @Override
    public void load() {
        capture(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (capture(intent)) {
            notifyListeners("shared", new JSObject(), true);
        }
    }

    private boolean capture(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) {
            return false;
        }
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null || text.isEmpty()) {
            return false;
        }
        JSObject o = new JSObject();
        o.put("text", text);
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        o.put("subject", subject == null ? "" : subject);
        pending = o;
        // 同じ共有を二度処理しないよう、受け取り済みにする
        intent.setAction(Intent.ACTION_MAIN);
        return true;
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        JSObject r = pending != null ? pending : new JSObject();
        pending = null;
        call.resolve(r);
    }
}
