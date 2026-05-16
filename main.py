from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session
from sqlalchemy import func
import models
from database import engine, get_db
from pydantic import BaseModel
from typing import List, Optional
import datetime

# მონაცემთა ბაზის ცხრილების შექმნა
models.Base.metadata.create_all(bind=engine)

app = FastAPI(title="ოჯახის ბიუჯეტის მართვის API")

# სტატიკური ფაილების და თემფლეითების კონფიგურაცია
app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

# Pydantic სქემები ვალიდაციისთვის
class CategoryCreate(BaseModel):
    name: str
    type: str  # 'income' ან 'expense'

class CategoryResponse(BaseModel):
    id: int
    name: str
    type: str

    class Config:
        from_attributes = True

class TransactionCreate(BaseModel):
    amount: float
    date: str  # YYYY-MM-DD
    description: Optional[str] = None
    category_id: int

class TransactionResponse(BaseModel):
    id: int
    amount: float
    date: datetime.date
    description: Optional[str]
    category_id: int
    category: CategoryResponse

    class Config:
        from_attributes = True

# --- HTML გვერდის მიწოდება ---
@app.get("/", response_class=HTMLResponse)
def read_root():
    return templates.TemplateResponse("index.html", {"request": {}})

# --- კატეგორიების ენდპოინთები ---
@app.get("/api/categories", response_model=List[CategoryResponse])
def get_categories(db: Session = Depends(get_db)):
    return db.query(models.Category).all()

@app.post("/api/categories", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
def create_category(category: CategoryCreate, db: Session = Depends(get_db)):
    if category.type not in ["income", "expense"]:
        raise HTTPException(status_code=400, detail="ტიპი უნდა იყოს 'income' ან 'expense'")
    
    db_category = db.query(models.Category).filter(models.Category.name == category.name).first()
    if db_category:
        raise HTTPException(status_code=400, detail="კატეგორია ამ სახელით უკვე არსებობს")
    
    new_category = models.Category(name=category.name, type=category.type)
    db.add(new_category)
    db.commit()
    db.refresh(new_category)
    return new_category

# --- ტრანზაქციების ენდპოინთები ---
@app.get("/api/transactions", response_model=List[TransactionResponse])
def get_transactions(db: Session = Depends(get_db)):
    return db.query(models.Transaction).order_by(models.Transaction.date.desc(), models.Transaction.id.desc()).all()

@app.post("/api/transactions", response_model=TransactionResponse, status_code=status.HTTP_201_CREATED)
def create_transaction(transaction: TransactionCreate, db: Session = Depends(get_db)):
    try:
        transaction_date = datetime.datetime.strptime(transaction.date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="თარიღის არასწორი ფორმატი, გამოიყენეთ YYYY-MM-DD")

    category = db.query(models.Category).filter(models.Category.id == transaction.category_id).first()
    if not category:
        raise HTTPException(status_code=404, detail="კატეგორია ვერ მოიძებნა")

    new_transaction = models.Transaction(
        amount=transaction.amount,
        date=transaction_date,
        description=transaction.description,
        category_id=transaction.category_id
    )
    db.add(new_transaction)
    db.commit()
    db.refresh(new_transaction)
    return new_transaction

@app.delete("/api/transactions/{transaction_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(transaction_id: int, db: Session = Depends(get_db)):
    transaction = db.query(models.Transaction).filter(models.Transaction.id == transaction_id).first()
    if not transaction:
        raise HTTPException(status_code=404, detail="ტრანზაქცია ვერ მოიძებნა")
    db.delete(transaction)
    db.commit()
    return

# --- ანალიტიკა და სტრუქტურა Chart.js-ისთვის ---
@app.get("/api/summary")
def get_summary(db: Session = Depends(get_db)):
    transactions = db.query(models.Transaction).all()
    
    total_income = 0.0
    total_expense = 0.0
    expenses_by_category = {}

    for t in transactions:
        if t.category.type == "income":
            total_income += t.amount
        else:
            total_expense += t.amount
            category_name = t.category.name
            expenses_by_category[category_name] = expenses_by_category.get(category_name, 0.0) + t.amount

    current_balance = total_income - total_expense

    return {
        "total_income": total_income,
        "total_expense": total_expense,
        "current_balance": current_balance,
        "chart_data": {
            "labels": list(expenses_by_category.keys()),
            "values": list(expenses_by_category.values())
        }
    }