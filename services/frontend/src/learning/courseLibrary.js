export function subjectTitle(subject, locale) {
    return (locale?.startsWith('kk') && subject?.title_kk) || subject?.title || '';
}

export function libraryCourses(courses, {subject, language, onlyFree, search, sortBy}) {
    const query = search?.trim().toLowerCase();
    const rows = courses.filter(course => {
        const info = course.study_subject;
        return course.status === 'published' &&
            (!subject || info?.code === subject) &&
            (!language || course.language === language) &&
            (!onlyFree || parseFloat(course.price) === 0) &&
            (!query || [course.title, info?.title, info?.title_kk].some(text => text?.toLowerCase().includes(query)));
    });
    const rank = {
        popular: c => c.enrolled_students_count,
        new: c => c.id,
        rating: c => c.average_rating,
        price_asc: c => -Number(c.price),
        price_desc: c => c.price,
    }[sortBy];
    return rank ? rows.sort((a,b) => (rank(b) || 0) - (rank(a) || 0)) : rows;
}
