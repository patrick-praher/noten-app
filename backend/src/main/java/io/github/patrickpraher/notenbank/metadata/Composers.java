package io.github.patrickpraher.notenbank.metadata;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/** Well-known composers, so that "Beethoven" in a file name becomes "Ludwig van Beethoven". */
public final class Composers {

    private static final Map<String, String> BY_SURNAME = Map.ofEntries(
            Map.entry("bach", "Johann Sebastian Bach"),
            Map.entry("beethoven", "Ludwig van Beethoven"),
            Map.entry("mozart", "Wolfgang Amadeus Mozart"),
            Map.entry("chopin", "Frédéric Chopin"),
            Map.entry("schubert", "Franz Schubert"),
            Map.entry("schumann", "Robert Schumann"),
            Map.entry("brahms", "Johannes Brahms"),
            Map.entry("handel", "Georg Friedrich Händel"),
            Map.entry("haendel", "Georg Friedrich Händel"),
            Map.entry("haydn", "Joseph Haydn"),
            Map.entry("vivaldi", "Antonio Vivaldi"),
            Map.entry("tchaikovsky", "Pjotr Iljitsch Tschaikowski"),
            Map.entry("tschaikowsky", "Pjotr Iljitsch Tschaikowski"),
            Map.entry("tschaikowski", "Pjotr Iljitsch Tschaikowski"),
            Map.entry("debussy", "Claude Debussy"),
            Map.entry("satie", "Erik Satie"),
            Map.entry("liszt", "Franz Liszt"),
            Map.entry("mendelssohn", "Felix Mendelssohn Bartholdy"),
            Map.entry("grieg", "Edvard Grieg"),
            Map.entry("dvorak", "Antonín Dvořák"),
            Map.entry("ravel", "Maurice Ravel"),
            Map.entry("verdi", "Giuseppe Verdi"),
            Map.entry("puccini", "Giacomo Puccini"),
            Map.entry("pachelbel", "Johann Pachelbel"),
            Map.entry("joplin", "Scott Joplin"),
            Map.entry("gershwin", "George Gershwin"),
            Map.entry("elgar", "Edward Elgar"),
            Map.entry("purcell", "Henry Purcell"),
            Map.entry("telemann", "Georg Philipp Telemann"),
            Map.entry("scarlatti", "Domenico Scarlatti"),
            Map.entry("rachmaninoff", "Sergei Rachmaninoff"),
            Map.entry("rachmaninow", "Sergei Rachmaninoff"),
            Map.entry("mussorgsky", "Modest Mussorgski"),
            Map.entry("saint-saens", "Camille Saint-Saëns"),
            Map.entry("faure", "Gabriel Fauré"),
            Map.entry("albeniz", "Isaac Albéniz"),
            Map.entry("tarrega", "Francisco Tárrega"),
            Map.entry("giuliani", "Mauro Giuliani"),
            Map.entry("carcassi", "Matteo Carcassi"),
            Map.entry("clementi", "Muzio Clementi"),
            Map.entry("czerny", "Carl Czerny"),
            Map.entry("burgmuller", "Friedrich Burgmüller"),
            Map.entry("bizet", "Georges Bizet"),
            Map.entry("offenbach", "Jacques Offenbach"),
            Map.entry("rossini", "Gioachino Rossini"),
            Map.entry("mahler", "Gustav Mahler"),
            Map.entry("bruckner", "Anton Bruckner"),
            Map.entry("smetana", "Bedřich Smetana"),
            Map.entry("paganini", "Niccolò Paganini"),
            Map.entry("corelli", "Arcangelo Corelli"),
            Map.entry("monteverdi", "Claudio Monteverdi"),
            Map.entry("wagner", "Richard Wagner"));

    private Composers() {
    }

    /** Full name for a surname ("Beethoven", "Dvorak") or a full name already known. */
    public static Optional<String> fullName(String name) {
        if (name == null) {
            return Optional.empty();
        }
        String key = fold(name);
        String bySurname = BY_SURNAME.get(key);
        if (bySurname != null) {
            return Optional.of(bySurname);
        }
        return BY_SURNAME.values().stream().filter(full -> fold(full).equals(key)).findFirst();
    }

    public static boolean isKnown(String name) {
        return fullName(name).isPresent();
    }

    /** Lower case without accents, single spaces: "Dvořák" → "dvorak". */
    static String fold(String s) {
        String n = Normalizer.normalize(s.strip(), Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return n.toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }
}
