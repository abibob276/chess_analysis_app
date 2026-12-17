# chess_analysis_app

# Shaxsiy Shaxmat Yordamchisi

Stockfish dvigateli asosida shaxmat pozitsiyalarini tahlil qilish va bir nechta o‘yinni parallel yuritishga mo‘ljallangan veb-ilova.

## Asosiy funksionallik
- **Ko‘p o‘yinli ish maydoni:** bir vaqtda bir nechta o‘yin (tab) ochish, ularni nomlash, almashtirish, yopish va `localStorage` orqali saqlash.
- **Tomoni tanlash va yurish:** oq yoki qora tomonni tanlash, taxtani aylantirish, donalarni sudrab yoki bosib yurish, piyoda aylanishi (`promotion`) tanlovi va yurishlar tarixida ortga/oldinga yurish.
- **Stockfish tahlili:** pozitsiyani baholash (`eval bar` va raqamli baho), chuqurlik (`depth`) darajasini sozlash, o‘zingiz yoki raqib uchun eng yaxshi yurishni hisoblash va taxtada strelka bilan ko‘rsatish.
- **Vizual belgilar va material:** olingan donalar va ochkolar farqini ko‘rsatish, oxirgi yurish, tanlangan dona, mumkin bo‘lgan yurish kataklari va shoh (`check`) holatini ajratib ko‘rsatish.
- **Pozitsiya kiritish:** modal oynada taxtada qo‘lda pozitsiya terish yoki `FEN` / `PGN` matnini kiritib holatni yuklash.
