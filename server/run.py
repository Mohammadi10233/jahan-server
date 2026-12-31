#!/usr/bin/env python3
"""اجرای سرور جهان چهارم:  python run.py   (پورت از متغیر PORT یا 8000)"""
import logging
import os
import sys
import pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import uvicorn  # noqa: E402
from jc.config import CFG  # noqa: E402

if __name__ == '__main__':
    logging.basicConfig(level=getattr(logging, CFG.log_level.upper(), logging.INFO), format='%(asctime)s %(levelname)s %(name)s: %(message)s')
    port = int(os.environ.get('PORT', '8000'))
    uvicorn.run('jc.api:app', host='0.0.0.0', port=port, workers=1, log_level='warning', access_log=False)
