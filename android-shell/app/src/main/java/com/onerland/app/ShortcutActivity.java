package com.onerland.app;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

public abstract class ShortcutActivity extends Activity {
    protected abstract String feature();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent target = new Intent(this, MainActivity.class);
        target.setAction("com.onerland.app.action.OPEN_SHORTCUT");
        target.putExtra("shortcut", feature());
        target.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(target);
        finish();
        overridePendingTransition(0, 0);
    }

    @Override
    public void finish() {
        super.finish();
        overridePendingTransition(0, 0);
    }
}
