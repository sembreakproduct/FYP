from motor.motor_asyncio import AsyncIOMotorClient
import os
import certifi

MONGODB_URL = os.getenv(
    "MONGODB_URL",
    "mongodb+srv://jack:jkl654321@user.4ivnsyx.mongodb.net/?appName=User",
)

client = None
db = None

def connect_to_mongo():
    global client, db
    # Pass certifi's CA bundle so Python 3.14 (no built-in CA bundle on macOS)
    # can validate MongoDB Atlas TLS certs.
    client = AsyncIOMotorClient(MONGODB_URL, tlsCAFile=certifi.where())
    db = client.immigrai

def close_mongo_connection():
    global client
    if client:
        client.close()

def get_db():
    return db
