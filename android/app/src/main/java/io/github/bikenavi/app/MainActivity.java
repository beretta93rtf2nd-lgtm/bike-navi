package io.github.bikenavi.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // アプリ内で作った部品(共有の受け取り)を登録
        registerPlugin(ShareInPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
