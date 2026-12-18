/**
 * 广告类型
 * 0- 未知 1-激励视频 2-插屏
 */
var _adType = 0;

var _huhuFailback;


var _huhuVideoSuccessback;

/**
 * 0默认  1展示成功
 */
var _rewardVideoStatus = 0


var _huhuInterstitialSuccess;
//0默认  1展示成功
var _interstitialStatus = 0;

function HUHU_gameLoadingCompleted(){
}


// Show image ad
function huhu_showRewardedVideoAd(callback, failback) {
    _adType = 1;
    console.log("huhu_showRewardedVideoAd:");
    if (typeof (callback) == "function") {
        _huhuVideoSuccessback = callback;
    } else {
        _huhuVideoSuccessback = null;
    }
    if (typeof (failback) == "function") {
        _huhuFailback = failback;
    } else {
        _huhuFailback = null;
    }
    if (typeof (android) != "undefined") {
        let params = ""
        try {
            android.showRewardVideo(params);
        } catch (e) {
            console.log("调用Android展示激励视频catch", e);
        }
    } else {
        console.log(6666, typeof (android))
        sendFail();
    }
}

function huhu_showInterstitialAd(callback, failback) {
    _adType = 2;
    console.log("huhu_showInterstitialAd:");
    if (typeof (callback) == "function") {
        _huhuInterstitialSuccess = callback;
    } else {
        _huhuInterstitialSuccess = null;
    }
    if (typeof (failback) == "function") {
        _huhuFailback = failback;
    } else {
        _huhuFailback = null;
    }
    if (typeof (android) != "undefined") {
        let params = ""
        try {
            android.showInterstitial(params);
        } catch (e) {
            console.log("调用Android展示插屏catch", e);
        }
    } else {
        console.log(6666, typeof (android))
        sendFail();
    }
}


function onRewardVideoShow() {
    console.log("激励视频展示");
    _rewardVideoStatus = 1;
}

function onReward() {
    console.log("激励视频下发奖励");
    _rewardVideoStatus = 1;
    // if (_huhuVideoSuccessback) {
    //     console.log("---------奖励下发---------");
    //     _huhuVideoSuccessback();
    // }
    // _huhuFailback = null;
    // _huhuVideoSuccessback = null;
}

function onInterstitialShow() {
    console.log("插屏广告展示成功");
    _interstitialStatus = 1;
}


function onAdClose() {
    console.log("广告关闭");
    if (_adType === 1){
        if (_rewardVideoStatus === 1 && _huhuVideoSuccessback) {
            _huhuVideoSuccessback();
        }else {
            _huhuFailback && _huhuFailback();
        }
    } else if (_adType === 2){
        if (_interstitialStatus === 1 && _huhuInterstitialSuccess) {
            _huhuInterstitialSuccess();
        }else {
            _huhuFailback && _huhuFailback();
        }
    }


    _interstitialStatus = 0
    _huhuInterstitialSuccess = null;
    _huhuFailback = null;

    _rewardVideoStatus =0;
    _huhuVideoSuccessback = null;

    _adType = 0;
}

function onAdFail() {
    console.log("广告失败");
    sendFail()
}


function sendFail() {
    console.log("广告展示失败");
    if (_huhuFailback) {
        console.log("---------广告展示失败---------");
        _huhuFailback();
    }
    _huhuFailback = null;
    _huhuVideoSuccessback = null;
    _huhuInterstitialSuccess = null;
}