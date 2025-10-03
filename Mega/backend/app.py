from flask import Flask, request, jsonify
from flask_cors import CORS
import json
import os
from datetime import datetime

app = Flask(__name__)
CORS(app)

DATA_FILE = os.path.join(os.path.dirname(__file__), 'data.json')

def load_data():
    if not os.path.exists(DATA_FILE):
        return {"users": [], "bookings": []}
    with open(DATA_FILE, 'r', encoding='utf-8') as f:
        try:
            return json.load(f)
        except Exception:
            return {"users": [], "bookings": []}

def save_data(data):
    with open(DATA_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

STATIONS = [
    'CSMT', 'Byculla', 'Dadar', 'Matunga', 'Sion', 'Kurla', 'Ghatkopar', 'Vidyavihar', 'Vikhroli', 'Kanjurmarg', 'Bhandup', 'Nahur', 'Mulund', 'Thane', 'Airoli'
]

def estimate_distance_km(a, b):
    try:
        ia = STATIONS.index(a)
        ib = STATIONS.index(b)
        hops = abs(ia - ib)
        return max(1, hops * 2.5)
    except ValueError:
        return 0

def calculate_fare(origin, destination, passengers, luggage_kg):
    distance_km = estimate_distance_km(origin, destination)
    base = 30
    per_km = 12 * distance_km
    pax_extra = max(0, passengers - 1) * 20
    luggage = max(0, luggage_kg) * 2
    fare = round(base + per_km + pax_extra + luggage)
    return fare, distance_km

@app.get('/api/stations')
def stations():
    return jsonify({"stations": STATIONS})

@app.post('/api/fare')
def fare():
    data = request.get_json(force=True)
    origin = data.get('origin')
    destination = data.get('destination')
    passengers = int(data.get('passengers', 1))
    luggage = int(data.get('luggageKg', 0))
    fare, distance_km = calculate_fare(origin, destination, passengers, luggage)
    return jsonify({"fare": fare, "distanceKm": distance_km})

@app.post('/api/register')
def register():
    data = request.get_json(force=True)
    name = data.get('name')
    email = data.get('email')
    role = data.get('role')
    password = data.get('password')
    store = load_data()
    if any(u['email'] == email for u in store['users']):
        return jsonify({"error": "Email already registered"}), 400
    store['users'].append({"name": name, "email": email, "role": role, "password": password})
    save_data(store)
    return jsonify({"ok": True})

@app.post('/api/login')
def login():
    data = request.get_json(force=True)
    email = data.get('email')
    password = data.get('password')
    store = load_data()
    user = next((u for u in store['users'] if u['email'] == email and u['password'] == password), None)
    if not user:
        return jsonify({"error": "Invalid credentials"}), 401
    # For demo we do not issue tokens; frontend stores basic profile
    return jsonify({"user": {"name": user['name'], "email": user['email'], "role": user['role']}})

@app.get('/api/bookings')
def list_bookings():
    store = load_data()
    return jsonify({"bookings": list(reversed(store['bookings']))})

@app.post('/api/bookings')
def create_booking():
    data = request.get_json(force=True)
    origin = data.get('origin')
    destination = data.get('destination')
    passengers = int(data.get('passengers', 1))
    luggage = int(data.get('luggageKg', 0))
    fare, distance_km = calculate_fare(origin, destination, passengers, luggage)
    booking = {
        "id": f"BKG-{int(datetime.utcnow().timestamp()*1000)}",
        "origin": origin,
        "destination": destination,
        "passengers": passengers,
        "luggageKg": luggage,
        "fare": fare,
        "distanceKm": distance_km,
        "status": "Requested",
        "payment": "Pending",
        "createdAt": datetime.utcnow().isoformat() + 'Z'
    }
    store = load_data()
    store['bookings'].append(booking)
    save_data(store)
    return jsonify({"booking": booking})

@app.post('/api/chatbot')
def chatbot():
    data = request.get_json(force=True)
    text = (data.get('text') or '').lower()
    if 'fare' in text:
        msg = 'Fares are calculated by distance, passengers, and luggage.'
    elif 'luggage' in text:
        msg = 'Drivers assist with luggage up to safe limits.'
    elif 'book' in text:
        msg = 'Use the Book Ferry page to request a ride.'
    elif 'contact' in text or 'help' in text:
        msg = 'Our helpline is 1800-123-3737.'
    else:
        msg = 'I can help with booking, fares, luggage, and contact info.'
    return jsonify({"reply": msg})

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)



