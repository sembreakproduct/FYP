from fastapi import APIRouter, HTTPException, Response, Request
from pydantic import BaseModel, EmailStr
from datetime import datetime, timezone
from app import database
import os
import bcrypt

router = APIRouter()
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"
COOKIE_SAMESITE = os.getenv("COOKIE_SAMESITE", "lax")
COOKIE_MAX_AGE = int(os.getenv("COOKIE_MAX_AGE", "604800"))


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))

class UserRegister(BaseModel):
    email: EmailStr
    full_name: str
    password: str

class UserLogin(BaseModel):
    email: EmailStr
    password: str

@router.post("/register")
async def register(user: UserRegister, response: Response):
    users_collection = database.client.immigrai.users
    existing_user = await users_collection.find_one({"_id": user.email})
    if existing_user:
        raise HTTPException(status_code=400, detail="Email already registered")

    hashed_password = hash_password(user.password)
    
    new_user = {
        "_id": user.email,
        "email": user.email,
        "full_name": user.full_name,
        "password_hash": hashed_password,
        "created_at": datetime.now(timezone.utc),
        "last_login_at": datetime.now(timezone.utc),
        "onboarding": None
    }
    
    await users_collection.insert_one(new_user)
    
    # Simple session cookie simulation
    response.set_cookie(
        key="session_id",
        value=user.email,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite=COOKIE_SAMESITE,
        max_age=COOKIE_MAX_AGE,
    )
    return {"message": "User created successfully", "email": user.email}

@router.post("/login")
async def login(user: UserLogin, response: Response):
    users_collection = database.client.immigrai.users
    existing_user = await users_collection.find_one({"_id": user.email})
    if not existing_user or not verify_password(user.password, existing_user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
        
    await users_collection.update_one(
        {"_id": user.email}, 
        {"$set": {"last_login_at": datetime.now(timezone.utc)}}
    )

    response.set_cookie(
        key="session_id",
        value=user.email,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite=COOKIE_SAMESITE,
        max_age=COOKIE_MAX_AGE,
    )
    return {"message": "Logged in successfully", "email": user.email}

@router.get("/me")
async def get_current_user(request: Request):
    session_id = request.cookies.get("session_id")
    if not session_id:
        raise HTTPException(status_code=401, detail="Not authenticated")
        
    users_collection = database.client.immigrai.users
    user = await users_collection.find_one({"_id": session_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    return {
        "email": user["email"],
        "full_name": user["full_name"],
        "onboarding": user.get("onboarding")
    }

@router.post("/logout")
async def logout(response: Response):
    response.delete_cookie("session_id")
    return {"message": "Logged out successfully"}
