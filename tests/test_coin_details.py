import unittest

from services.coin_details import clean_details, finite, safe_url


class CoinDetailsTests(unittest.TestCase):
    def test_links_reject_unsafe_destinations(self):
        for value in ('javascript:alert(1)', 'http://localhost/', 'http://127.0.0.1/',
                      'https://user:password@example.com/', 'http://10.0.0.1/'):
            self.assertEqual(safe_url(value), '')
        self.assertEqual(safe_url('https://bitcoin.org/'), 'https://bitcoin.org/')

    def test_identity_and_exchange_verification(self):
        body = {'id': 'bitcoin', 'description': {'en': '<b>Bitcoin</b>'},
                'tickers': [{'coin_id': 'bitcoin', 'base': 'btc', 'target': 'usdt',
                             'market': {'identifier': 'bybit', 'name': 'Bybit'}},
                            {'coin_id': 'another-coin', 'base': 'BTC'}]}
        detail = clean_details(body, 'bitcoin')
        self.assertEqual(detail['description'], 'Bitcoin')
        self.assertEqual(len(detail['tickers']), 1)
        self.assertEqual(detail['tickers'][0]['base'], 'BTC')
        with self.assertRaises(ValueError):
            clean_details(body, 'another-coin')

    def test_signed_metrics_preserved(self):
        self.assertEqual(finite(-4.25), -4.25)
        self.assertIsNone(finite(float('nan')))
        self.assertIsNone(finite(float('inf')))


if __name__ == '__main__':
    unittest.main()
