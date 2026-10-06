// src/context/BookContext.tsx
import React, {
    createContext,
    ReactNode,
    useContext,
    useCallback,
    useEffect,
    useState,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Passage, passageUrl, readPassageUrl } from "../utils/Book/passageUrl";


// 1️⃣ Define the shape of your context
// Using consistent callback pattern for all setters
interface BookContextType {
    book: string;
    chapter: number;
    verse: number;
    verseRequestId: number;
    passageError: string | null;
    isPassagePending: boolean;
    selectPassage: (book: string, chapter?: number, verse?: number) => void;
    locationName: string;
    locationCoords: [number, number];
    setBookTheme: (newBook: string) => void;
    setSelectedChapter: (chapter: number | ((prev: number) => number)) => void;
    setVerseContext: (verse: number | ((prev: number) => number)) => void;
    setTopicContext: (topics: string[]) => void;
    setLocationName: (name: string | ((prev: string) => string)) => void;
    setLocationCoords: (coords: [number, number] | ((prev: [number, number]) => [number, number])) => void;
}

// 2️⃣ Create the context with default value `undefined`
const BookContext = createContext<BookContextType | undefined>(undefined);

// 3️⃣ Define props for the provider
interface BookProviderProps {
    children: ReactNode;
}

// 4️⃣ Provider component
export const BookProvider: React.FC<BookProviderProps> = ({ children }) => {
    const location = useLocation();
    const navigate = useNavigate();
    const [selection, setSelection] = useState(() => ({
        location,
        passage: readPassageUrl(location.pathname, location.search) ??
            { book: "Genesis", chapter: 0, verse: 1, passageError: null } as Passage,
        pending: false,
        requestId: 0,
    }));

    // Reconcile during render so children never load/scroll the previous passage
    // on a direct link or POP. React retries this provider before rendering them.
    if (selection.location !== location) {
        setSelection({
            location,
            passage: readPassageUrl(location.pathname, location.search) ?? selection.passage,
            pending: false,
            requestId: selection.requestId + 1,
        });
    }

    useEffect(() => {
        if (selection.location !== location || !selection.pending) return;
        const { book, chapter, verse } = selection.passage;
        const destination = passageUrl(book, chapter, verse);
        if (destination === location.pathname + location.search) {
            setSelection((previous) => ({
                ...previous,
                passage: readPassageUrl(location.pathname, location.search) ?? previous.passage,
                pending: false,
            }));
        } else {
            navigate(destination);
        }
    }, [selection, location, navigate]);

    const { book, chapter, verse, passageError } = selection.passage;
    const [topics, setTopics] = useState<string[]>([]);
    const [locationName, setLocationName] = useState<string>('Jerusalem');
    const [locationCoords, setLocationCoords] = useState<[number, number]>([35.2137, 31.7683]);


    const updatePassage = useCallback((update: (previous: Passage) => Passage, request = false, open = false) => {
        setSelection((previous) => ({
            ...previous,
            passage: { ...update(previous.passage), passageError: null },
            pending: open || previous.pending ||
                readPassageUrl(previous.location.pathname, previous.location.search) !== null,
            requestId: previous.requestId + (request ? 1 : 0),
        }));
    }, []);

    const setBookTheme = useCallback((book: string) => {
        updatePassage((previous) => ({ ...previous, book }));
    }, [updatePassage]);

    const setSelectedChapter = useCallback((next: React.SetStateAction<number>) => {
        updatePassage((previous) => ({
            ...previous, chapter: typeof next === "function" ? next(previous.chapter) : next,
        }));
    }, [updatePassage]);

    // Selecting even the same verse again is a new navigation request.
    const setVerseContext = useCallback((nextVerse: React.SetStateAction<number>) => {
        updatePassage((previous) => ({
            ...previous, verse: typeof nextVerse === "function" ? nextVerse(previous.verse) : nextVerse,
        }), true);
    }, [updatePassage]);

    const selectPassage = useCallback((book: string, chapter = 0, verse = 1) => {
        updatePassage(() => ({ book, chapter, verse, passageError: null }), true, true);
    }, [updatePassage]);

    const setTopicContext = (newTopics: string[]) => {
        setTopics(newTopics);
    };

    return (
        <BookContext.Provider
            value={{
                book,
                chapter,
                verse,
                verseRequestId: selection.requestId,
                passageError,
                isPassagePending: selection.pending,
                selectPassage,
                locationName,
                locationCoords,
                setBookTheme,
                setSelectedChapter,
                setVerseContext,
                setTopicContext,
                setLocationName,
                setLocationCoords,
            }}
        >
            {children}
        </BookContext.Provider>
    );
};

// 5️⃣ Custom hook
export const useBook = (): BookContextType => {
    const context = useContext(BookContext);
    if (!context) {
        throw new Error("useBook must be used within a BookProvider");
    }
    return context;
};
