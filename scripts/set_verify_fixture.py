import argparse
import asyncio
from datetime import datetime, timedelta, timezone
import sys

sys.path.append('/app/backend')
from server import db, _verification_hash


async def main(email: str, user_id: str, code: str, mode: str):
    now = datetime.now(timezone.utc)
    expires_at = now - timedelta(minutes=1) if mode == 'expired' else now + timedelta(minutes=30)
    doc = {
        'email': email,
        'code_hash': _verification_hash(user_id, code),
        'expires_at': expires_at,
        'attempts': 0,
        'used': False,
        'requested_at': now - timedelta(minutes=2),
        'sent_at': now - timedelta(minutes=2),
        'delivery_status': 'sent',
    }
    await db.email_verifications.update_one({'email': email}, {'$set': doc, '$unset': {'code': '', 'provider_retry_at': ''}}, upsert=True)
    print(f'Seeded verification fixture mode={mode} email={email} code={code}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--email', required=True)
    parser.add_argument('--user-id', required=True)
    parser.add_argument('--code', required=True)
    parser.add_argument('--mode', choices=['valid', 'expired'], default='valid')
    args = parser.parse_args()
    asyncio.run(main(args.email, args.user_id, args.code, args.mode))
