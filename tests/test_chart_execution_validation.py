import unittest
from unittest.mock import patch
import app as web

class ChartExecutionValidationTests(unittest.TestCase):
    def test_fresh_unsupported_frames_never_start_fetching_or_node(self):
        with web.app.app_context(),patch.object(web,'fetch_historical_candles') as fetch:
            for frame in ('1m','5m','6m','12m'):
                with self.subTest(frame=frame),self.assertRaisesRegex(ValueError,'above 5 minutes'):
                    web.run_shared_backtest_engine('bybit','BTCUSDT',frame,'30d','RelativeStrengthFreshV3',.055,.02,300)
            with self.assertRaisesRegex(ValueError,'5m execution'):
                web.run_shared_backtest_engine('bybit','BTCUSDT','1h','30d','RelativeStrengthFreshV3',.055,.02,300,execution_timeframe='15m')
            fetch.assert_not_called()

    def test_valid_signal_frame_reaches_candle_fetch(self):
        with web.app.app_context(),patch.object(web,'fetch_historical_candles',side_effect=RuntimeError('fetch reached')) as fetch:
            for frame in ('15m','30m','1h','4h'):
                with self.subTest(frame=frame),self.assertRaisesRegex(RuntimeError,'fetch reached'):
                    web.run_shared_backtest_engine('bybit','BTCUSDT',frame,'30d','RelativeStrengthFreshV3',.055,.02,300)
            self.assertEqual(fetch.call_count,4)

if __name__=='__main__':unittest.main()
