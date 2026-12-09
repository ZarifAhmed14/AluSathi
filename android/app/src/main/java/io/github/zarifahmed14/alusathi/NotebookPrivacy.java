package io.github.zarifahmed14.alusathi;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NotebookPrivacy")
public class NotebookPrivacy extends Plugin {
    @PluginMethod public void status(PluginCall call) {
        MainActivity activity = (MainActivity)getActivity();
        call.resolve(new JSObject().put("enabled", activity.lockEnabled()).put("available", activity.deviceSecure()));
    }
    @PluginMethod public void setEnabled(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        if (enabled == null) { call.reject("invalid_setting"); return; }
        getActivity().runOnUiThread(() -> {
            MainActivity activity = (MainActivity)getActivity();
            activity.authenticate(ok -> { if (!ok) { call.reject("unlock_cancelled"); return; } activity.setLock(enabled); call.resolve(); });
        });
    }
}
