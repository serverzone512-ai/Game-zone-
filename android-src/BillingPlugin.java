package com.gamezone.app;

import com.android.billingclient.api.*;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.List;

/** Minimal Google Play Billing bridge: purchase(productId) and restore(). Coins are granted by the server, not here. */
@CapacitorPlugin(name = "Billing")
public class BillingPlugin extends Plugin implements PurchasesUpdatedListener {
    private BillingClient client;
    private PluginCall pendingPurchase;

    private void connect(Runnable onReady, PluginCall call) {
        if (client == null) {
            client = BillingClient.newBuilder(getContext())
                .setListener(this)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .build();
        }
        if (client.isReady()) { onReady.run(); return; }
        client.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(BillingResult r) {
                if (r.getResponseCode() == BillingClient.BillingResponseCode.OK) onReady.run();
                else call.reject("Billing unavailable: " + r.getDebugMessage());
            }
            @Override public void onBillingServiceDisconnected() { }
        });
    }

    @PluginMethod
    public void purchase(PluginCall call) {
        final String productId = call.getString("productId");
        if (productId == null) { call.reject("productId missing"); return; }
        connect(() -> {
            QueryProductDetailsParams.Product prod = QueryProductDetailsParams.Product.newBuilder()
                .setProductId(productId).setProductType(BillingClient.ProductType.INAPP).build();
            client.queryProductDetailsAsync(
                QueryProductDetailsParams.newBuilder().setProductList(List.of(prod)).build(),
                (result, details) -> {
                    if (result.getResponseCode() != BillingClient.BillingResponseCode.OK || details == null || details.isEmpty()) {
                        call.reject("Product not found: " + productId); return;
                    }
                    BillingFlowParams.ProductDetailsParams pdp = BillingFlowParams.ProductDetailsParams.newBuilder()
                        .setProductDetails(details.get(0)).build();
                    BillingFlowParams flow = BillingFlowParams.newBuilder().setProductDetailsParamsList(List.of(pdp)).build();
                    pendingPurchase = call;
                    getActivity().runOnUiThread(() -> {
                        BillingResult br = client.launchBillingFlow(getActivity(), flow);
                        if (br.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                            pendingPurchase = null; call.reject("Could not start purchase: " + br.getDebugMessage());
                        }
                    });
                });
        }, call);
    }

    @Override
    public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        PluginCall call = pendingPurchase; pendingPurchase = null;
        if (call == null) return;
        int code = result.getResponseCode();
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) { call.reject("cancelled"); return; }
        if (code != BillingClient.BillingResponseCode.OK || purchases == null || purchases.isEmpty()) {
            call.reject("Purchase failed: " + result.getDebugMessage()); return;
        }
        Purchase p = purchases.get(0);
        if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) { call.reject("Payment pending"); return; }
        JSObject o = new JSObject();
        o.put("productId", p.getProducts().get(0));
        o.put("purchaseToken", p.getPurchaseToken());
        o.put("orderId", p.getOrderId());
        call.resolve(o);
    }

    /** Purchases that were paid but not yet consumed (e.g. app closed before the server confirmed). */
    @PluginMethod
    public void restore(PluginCall call) {
        connect(() -> client.queryPurchasesAsync(
            QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
            (result, purchases) -> {
                JSArray arr = new JSArray();
                List<Purchase> list = purchases == null ? new ArrayList<>() : purchases;
                for (Purchase p : list) {
                    if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
                    JSObject o = new JSObject();
                    o.put("productId", p.getProducts().get(0));
                    o.put("purchaseToken", p.getPurchaseToken());
                    arr.put(o);
                }
                JSObject res = new JSObject(); res.put("purchases", arr); call.resolve(res);
            }), call);
    }
}
