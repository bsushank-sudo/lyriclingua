// Shared language catalog (safe for client and server).

export interface LanguageOption {
  code: string;
  name: string;
  native: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: "en", name: "English", native: "English" },
  { code: "it", name: "Italian", native: "Italiano" },
  { code: "es", name: "Spanish", native: "Espanol" },
  { code: "fr", name: "French", native: "Francais" },
  { code: "de", name: "German", native: "Deutsch" },
  { code: "pt", name: "Portuguese", native: "Portugues" },
  { code: "ja", name: "Japanese", native: "Nihongo" },
  { code: "ko", name: "Korean", native: "Hangugeo" },
  { code: "hi", name: "Hindi", native: "Hindi" },
];

export function langName(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.name ?? code;
}

export function langNative(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.native ?? code;
}

export interface CuratedSong {
  title: string;
  artist: string;
  note: string;
}

export const CURATED: Record<string, CuratedSong[]> = {
  it: [
    { title: "Bella ciao", artist: "Modena City Ramblers", note: "The resistance folk anthem" },
    { title: "Volare", artist: "Domenico Modugno", note: "The classic that conquered the world" },
    { title: "Con te partiro", artist: "Andrea Bocelli", note: "Soaring, slow and easy to follow" },
    { title: "L'italiano", artist: "Toto Cutugno", note: "Playful words about being Italian" },
    { title: "O sole mio", artist: "Mario Lanza", note: "Naples' most famous serenade" },
  ],
  es: [
    { title: "Despacito", artist: "Luis Fonsi", note: "Slow chorus, perfect for beginners" },
    { title: "Bailando", artist: "Enrique Iglesias", note: "Repetitive and catchy" },
    { title: "La Bamba", artist: "Ritchie Valens", note: "Three lines on repeat" },
    { title: "Vivir mi vida", artist: "Marc Anthony", note: "Salsa motivation in short lines" },
  ],
  fr: [
    { title: "La vie en rose", artist: "Edith Piaf", note: "The most covered French chanson" },
    { title: "Je veux", artist: "Zaz", note: "Clear, punchy everyday vocabulary" },
    { title: "Derniere danse", artist: "Indila", note: "Slow verses, big chorus" },
    { title: "Tous les memes", artist: "Stromae", note: "Clever storytelling in simple French" },
  ],
  de: [
    { title: "99 Luftballons", artist: "Nena", note: "A story in short lines" },
    { title: "Atemlos durch die Nacht", artist: "Helene Fischer", note: "Repetitive pop Schlager" },
    { title: "Du hast", artist: "Rammstein", note: "Very few words, very clear" },
  ],
  pt: [
    { title: "Garota de Ipanema", artist: "Tom Jobim", note: "Gentle bossa nova standard" },
    { title: "Ai se eu te pego", artist: "Michel Telo", note: "One phrase, on repeat" },
    { title: "Evidencias", artist: "Chitaozinho e Xororo", note: "Sertanejo ballad" },
  ],
  ja: [
    { title: "Lemon", artist: "Kenshi Yonezu", note: "Modern J-pop classic" },
    { title: "Ue o muite arukou", artist: "Kyu Sakamoto", note: "Known worldwide as Sukiyaki" },
    { title: "Paprika", artist: "Foorin", note: "Simple, kid-friendly lines" },
  ],
  ko: [
    { title: "Spring Day", artist: "BTS", note: "Emotional and slow" },
    { title: "Gangnam Style", artist: "PSY", note: "A global phenomenon" },
    { title: "Palette", artist: "IU", note: "Soft conversational lyrics" },
  ],
  hi: [
    { title: "Kun faya kun", artist: "A.R. Rahman", note: "Sufi poetry, slow pace" },
    { title: "Kesariya", artist: "Arijit Singh", note: "Bollywood blockbuster romance" },
    { title: "Chaiyya chaiyya", artist: "Sukhwinder Singh", note: "Train-top classic" },
    { title: "Tum se hi", artist: "Mohit Chauhan", note: "Gentle modern romantic" },
  ],
};
