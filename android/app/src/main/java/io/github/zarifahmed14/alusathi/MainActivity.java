package io.github.zarifahmed14.alusathi;

import com.getcapacitor.BridgeActivity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.os.Bundle;
import android.graphics.Color;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.function.Consumer;

public class MainActivity extends BridgeActivity {
    private static final int UNLOCK = 7012;
    private View cover;
    private Consumer<Boolean> pending;
    private boolean authenticating;

    @Override public void onCreate(Bundle state) {
        registerPlugin(NotebookPrivacy.class);
        super.onCreate(state);
        applyPrivacy();
        if (lockEnabled()) showCover();
    }
    boolean lockEnabled() { return getSharedPreferences("notebook-privacy", MODE_PRIVATE).getBoolean("enabled", false); }
    boolean deviceSecure() { return ((KeyguardManager)getSystemService(KEYGUARD_SERVICE)).isDeviceSecure(); }
    void setLock(boolean enabled) { getSharedPreferences("notebook-privacy", MODE_PRIVATE).edit().putBoolean("enabled", enabled).apply(); applyPrivacy(); }
    private void applyPrivacy() { if (lockEnabled()) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE); }
    void authenticate(Consumer<Boolean> result) {
        if (authenticating || !deviceSecure()) { result.accept(false); return; }
        Intent intent = ((KeyguardManager)getSystemService(KEYGUARD_SERVICE)).createConfirmDeviceCredentialIntent("আলুসাথী / AluSathi", "ফোনের PIN বা পাসওয়ার্ড দিয়ে খাতা খুলুন / Unlock your notebook");
        if (intent == null) { result.accept(false); return; }
        pending = result; authenticating = true;
        try { startActivityForResult(intent, UNLOCK); }
        catch (RuntimeException error) { authenticating = false; pending = null; result.accept(false); }
    }
    private void showCover() {
        if (cover != null) return;
        if (getBridge() != null) getBridge().getWebView().setVisibility(View.INVISIBLE);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL); layout.setGravity(Gravity.CENTER);
        layout.setPadding(40, 40, 40, 40); layout.setBackgroundColor(Color.rgb(238, 247, 242));
        TextView title = new TextView(this); title.setText("আলুসাথীর খাতা লক করা আছে\nNotebook locked");
        title.setTextSize(24); title.setTextColor(Color.rgb(17, 65, 49)); title.setGravity(Gravity.CENTER);
        Button unlock = new Button(this); unlock.setText("খুলুন / Unlock"); unlock.setMinHeight(64);
        unlock.setOnClickListener(view -> authenticate(ok -> { if (ok && cover != null) { ((android.view.ViewGroup)cover.getParent()).removeView(cover); cover = null; getBridge().getWebView().setVisibility(View.VISIBLE); } }));
        layout.addView(title); layout.addView(unlock); cover = layout;
        addContentView(cover, new android.view.ViewGroup.LayoutParams(-1, -1)); unlock.requestFocus();
    }
    @Override public void onPause() { if (lockEnabled() && !authenticating) showCover(); super.onPause(); }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (request != UNLOCK) { super.onActivityResult(request, result, data); return; }
        authenticating = false; Consumer<Boolean> callback = pending; pending = null;
        if (callback != null) callback.accept(result == RESULT_OK);
    }
    @Override public void onBackPressed() { if (cover != null) moveTaskToBack(true); else super.onBackPressed(); }
}
