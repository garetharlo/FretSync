package io.github.garetharlo.fretsync;

import android.os.Bundle;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // The back arrow steps back one page inside the app (src/app/back.ts); only on Home does it leave the app.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    leave(this);
                    return;
                }
                getBridge().getWebView().evaluateJavascript(
                    "(function(){try{return window.fretsyncBack?window.fretsyncBack():false}catch(e){return false}})()",
                    answer -> {
                        if (!"true".equals(answer)) leave(this);
                    });
            }
        });
    }

    private void leave(OnBackPressedCallback callback) {
        callback.setEnabled(false);
        getOnBackPressedDispatcher().onBackPressed();
        callback.setEnabled(true);
    }
}
