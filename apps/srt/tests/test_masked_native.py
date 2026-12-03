import asyncio
import sys
import types
import unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'python'))
sys.path.insert(0,str(ROOT/'python'/'backend'/'upstream'))
sys.path.insert(0,str(ROOT/'python'/'browser-support'))
from browser_bridge import masked_native_ranges
from app.services.disambiguation import DisambiguationService

class MaskedNativeTest(unittest.TestCase):
    def test_native_only_and_homographs(self):
        def target(a,word,tag='NNG',form=None):
            return dict(start=a,end=a+len(word),surface=word,morphology=[dict(tag=tag,form=form or word)])
        def record(origin,pos='명사'):
            return dict(origin_raw=origin,part_of_speech=pos)
        targets=[target(0,'사람'),target(3,'기사'),target(6,'미지'),target(9,'커피'),target(12,'먹','VV'),target(14,'혼합')]
        records={'사람':[record(None)],'기사':[record(None),record('記事')],'커피':[record('coffee')],'먹다':[record(None,'동사')],'혼합':[record('混合')]}
        self.assertEqual(masked_native_ranges(targets,records,{},DisambiguationService()._pos_matches),[[0,2],[12,13]])

if __name__=='__main__':unittest.main()
