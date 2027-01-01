import base64
import unittest
from server.library import pin_board, material, read


class Library(unittest.TestCase):
    def test_board(self):
        b = pin_board('export.csv',b'REF_DES,PIN_NUMBER,NET_NAME,PIN_X,PIN_Y,SIDE\nU1,1,VIN,10,5,TOP\nU1,2,GND,10,7,BOTTOM')
        self.assertEqual(b["nets"], ["GND","VIN"])
        self.assertEqual(b["components"][0]["pads"][1]["side"], "bottom")
        with self.assertRaises(ValueError):
            pin_board('no.csv', b'RefDes,Net\nU1,VIN')

    def test_bom(self):
        self.assertEqual(material(b'References,MPN\n"C1,C2",K10')[1]['model'], 'K10')
        with self.assertRaises(ValueError):
            material(b'RefDes,MPN\nU1,K10\nU1,K11')

    def test_text(self):
        self.assertEqual(read(dict(name='design.md',content=base64.b64encode(b'limits').decode()))['doc']['pages'],['limits'])
