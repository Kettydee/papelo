package com.papelo.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;

import java.io.File;
import java.io.FileNotFoundException;
import java.util.Locale;
import java.util.UUID;

/** Lends single files to the camera, share and print screens. Only files in one cache folder, and only when granted. */
public class SharedFiles extends ContentProvider {
    private static final int ID = 37;           // a random id and a dash come before the real name

    static File dir(Context c) {
        File d = new File(c.getCacheDir(), "shared");
        d.mkdirs();
        return d;
    }

    static File create(Context c, String name) {
        String safe = name.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_");
        if (safe.length() > 80) safe = safe.substring(safe.length() - 80);
        return new File(dir(c), UUID.randomUUID() + "-" + safe);
    }

    static Uri uri(File f) {
        return new Uri.Builder().scheme("content").authority("com.papelo.app.shared").appendPath(f.getName()).build();
    }

    private File file(Uri u) throws FileNotFoundException {
        String n = u.getLastPathSegment();
        if (n == null || n.length() <= ID || n.contains("/") || n.contains("..") && n.substring(ID).equals("..")) throw new FileNotFoundException();
        return new File(dir(getContext()), n);
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.parseMode(mode));
    }

    @Override
    public Cursor query(Uri u, String[] cols, String where, String[] args, String sort) {
        File f;
        try {
            f = file(u);
        } catch (FileNotFoundException e) {
            return null;
        }
        String[] want = cols == null ? new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : cols;
        Object[] row = new Object[want.length];
        for (int i = 0; i < want.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(want[i])) row[i] = f.getName().substring(ID);
            else if (OpenableColumns.SIZE.equals(want[i])) row[i] = f.length();
        }
        MatrixCursor c = new MatrixCursor(want, 1);
        c.addRow(row);
        return c;
    }

    @Override
    public String getType(Uri u) {
        String n = String.valueOf(u.getLastPathSegment());
        String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(n.substring(n.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT));
        return m == null ? "application/octet-stream" : m;
    }

    @Override
    public Uri insert(Uri u, ContentValues v) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int delete(Uri u, String where, String[] args) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int update(Uri u, ContentValues v, String where, String[] args) {
        throw new UnsupportedOperationException();
    }
}
