from typing import Optional, Any
from datetime import datetime, timezone
from pydantic import BaseModel, Field, EmailStr


class IeltsScores(BaseModel):
    listening: Optional[float] = None
    reading: Optional[float] = None
    writing: Optional[float] = None
    speaking: Optional[float] = None
    overall: Optional[float] = None
    test_date: Optional[datetime] = None

class LanguageTest(BaseModel):
    test_type: Optional[str] = None
    ielts: Optional[IeltsScores] = None
    toefl: Optional[Any] = None

class UserOnboarding(BaseModel):
    name: Optional[str] = None
    age: Optional[int] = None
    nationality: Optional[str] = None
    education: Optional[str] = None
    occupation: Optional[str] = None
    work_experience: Optional[int] = None
    income: Optional[str] = None
    wealth: Optional[str] = None
    language_test: Optional[LanguageTest] = None
    family_status: Optional[str] = None
    immigration_goals: Optional[str] = None
    timeline: Optional[str] = None

    # Personal documents — used by PDF Copilot to auto-fill immigration forms.
    # These are required by downstream forms (DS-156 etc.) except for the
    # passport number itself, which the user may not have yet. The pydantic
    # model keeps them Optional so existing records don't fail validation;
    # the frontend form enforces required-ness on submit.
    date_of_birth: Optional[str] = None          # ISO date YYYY-MM-DD
    city_of_birth: Optional[str] = None
    country_of_birth: Optional[str] = None
    sex: Optional[str] = None                    # "Male" | "Female" | "Non-binary"

    # Passport / travel document — nationality (legal identity) is above;
    # these describe the actual travel document the user carries. A BNO
    # passport holder's nationality may be "Hong Kong permanent resident"
    # while passport_type = "Hong Kong — BNO (British National Overseas)".
    passport_number: Optional[str] = None        # Optional — user may not have one yet
    passport_type: Optional[str] = None          # region/issuer (see PASSPORT_TYPES)
    passport_issue_date: Optional[str] = None    # ISO date YYYY-MM-DD
    passport_expiry_date: Optional[str] = None   # ISO date YYYY-MM-DD

    last_updated_at: Optional[datetime] = None

class UserRegister(BaseModel):
    email: EmailStr
    full_name: str
    password: str

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserDB(BaseModel):
    email: EmailStr
    full_name: str
    password_hash: str
    created_at: datetime
    last_login_at: Optional[datetime] = None
    onboarding: Optional[UserOnboarding] = None

    class Config:
        populate_by_name = True
        alias_generator = lambda string: "_id" if string == "email" else string
