from fastapi import APIRouter, HTTPException, Request
from ..models.user import UserOnboarding
from datetime import datetime, timezone
from app import database

router = APIRouter()

@router.put("/")
async def update_onboarding(request: Request, onboarding_data: UserOnboarding):
    session_id = request.cookies.get("session_id")
    if not session_id:
        raise HTTPException(status_code=401, detail="Not authenticated")
        
    users_collection = database.client.immigrai.users
    user = await users_collection.find_one({"_id": session_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    update_data = onboarding_data.model_dump(exclude_unset=True)
    update_data["last_updated_at"] = datetime.now(timezone.utc)
    
    await users_collection.update_one(
        {"_id": session_id},
        {"$set": {"onboarding": update_data}}
    )
    
    return {"message": "Onboarding information updated successfully"}

@router.get("/")
async def get_onboarding(request: Request):
    session_id = request.cookies.get("session_id")
    if not session_id:
        raise HTTPException(status_code=401, detail="Not authenticated")
        
    users_collection = database.client.immigrai.users
    user = await users_collection.find_one({"_id": session_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    return user.get("onboarding", {})
