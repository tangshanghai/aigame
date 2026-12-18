/*
 * Merge Planet · ad adapter
 *
 * This file does not implement ads itself. It maps game actions (revive,
 * interstitial) to the global functions exposed by huhu.js:
 *   - window.huhu_showRewardedVideoAd(success, fail)
 *   - window.huhu_showInterstitialAd(success, fail)
 *
 * The native Android WebView must provide android.showRewardVideo(params) and
 * android.showInterstitial(params), and call back using the huhu.js contract:
 *   onRewardVideoShow / onReward / onInterstitialShow / onAdClose / onAdFail.
 *
 * In a plain browser without an android bridge, calls reject immediately with
 * "unavailable"; the game falls back to a free revive / direct start so the
 * full game loop stays playable.
 */
(function () {
  'use strict';

  function adError(code, message) {
    var err = new Error(message || code);
    err.code = code;
    return err;
  }

  function AdManager(config) {
    this.config = config || {};
    this.busy = false;
  }

  AdManager.prototype._bridgeReady = function (kind) {
    // Method names must match what huhu.js actually calls:
    // huhu_showRewardedVideoAd -> android.showRewardVideo(params)
    // huhu_showInterstitialAd  -> android.showInterstitial(params)
    var method = kind === 'reward' ? 'showRewardVideo' : 'showInterstitial';
    try {
      if (typeof android === 'undefined' || !android) return false;
      return typeof android[method] === 'function';
    } catch (e) {
      return false;
    }
  };

  AdManager.prototype.hasRewardBridge = function () {
    return (
      !!this.config.enabled &&
      this._bridgeReady('reward') &&
      typeof window.huhu_showRewardedVideoAd === 'function'
    );
  };

  AdManager.prototype.hasInterstitialBridge = function () {
    return (
      !!this.config.enabled &&
      this._bridgeReady('interstitial') &&
      typeof window.huhu_showInterstitialAd === 'function'
    );
  };

  /**
   * Show a rewarded video.
   * resolve() runs only when huhu.js calls the success callback from onAdClose;
   * whether the reward is granted is decided by huhu.js (_rewardVideoStatus)
   * and the native callbacks.
   */
  AdManager.prototype.showRewarded = function () {
    return this._show('reward', 'huhu_showRewardedVideoAd');
  };

  /**
   * Show an interstitial. resolve() means the ad was shown and closed.
   */
  AdManager.prototype.showInterstitial = function () {
    return this._show('interstitial', 'huhu_showInterstitialAd');
  };

  AdManager.prototype._show = function (kind, huhuMethodName) {
    var self = this;
    return new Promise(function (resolve, reject) {
      if (!self.config.enabled) {
        reject(adError('disabled', 'Ads are disabled'));
        return;
      }
      if (self.busy) {
        reject(adError('busy', 'Another ad is already showing'));
        return;
      }
      if (!self._bridgeReady(kind)) {
        reject(adError('unavailable', 'No ad bridge is available in this environment'));
        return;
      }
      var huhuMethod = window[huhuMethodName];
      if (typeof huhuMethod !== 'function') {
        reject(adError('sdk_missing', 'huhu.js has not loaded'));
        return;
      }

      self.busy = true;
      var settled = false;
      var timer = null;

      function finish(ok, reason) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        self.busy = false;
        if (ok) {
          resolve();
        } else {
          reject(adError(reason || 'failed', 'The ad was not completed'));
        }
      }

      var timeoutMs = Number(self.config.timeoutMs) || 60000;
      timer = setTimeout(function () {
        finish(false, 'timeout');
      }, timeoutMs);

      try {
        // This is the actual entry point into huhu.js.
        huhuMethod(
          function () {
            finish(true);
          },
          function () {
            finish(false, 'failed');
          }
        );
      } catch (err) {
        if (window.console && console.warn) {
          console.warn('[ads] huhu call failed', err);
        }
        finish(false, 'exception');
      }
    });
  };

  window.AdManager = AdManager;
})();
