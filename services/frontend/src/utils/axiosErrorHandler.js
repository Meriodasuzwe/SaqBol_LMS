import { toast } from 'react-toastify';
// 🔥 Импортируем сам объект i18n напрямую (путь может отличаться, проверь его!)
import i18n from '../i18n';

export const setupAxiosInterceptors = (axiosInstance) => {

    axiosInstance.interceptors.response.use(
        (response) => response,
        (error) => {

            if (error.code === 'ERR_CANCELED' || error.config?.inlineError) return Promise.reject(error);

            // 1. Ошибка сети
            if (!error.response) {
                toast.error(i18n.t('api.networkError'), {
                    toastId: 'network-error', // один тост на все сетевые ошибки
                });
                return Promise.reject(error);
            }

            const status = error.response.status;

            // 2. Ошибки сервера (500+)
            if (status >= 500) {
                toast.error(i18n.t('api.serverError'), {
                    toastId: 'server-error',
                });
                return Promise.reject(error);
            }

            // 3. Клиентские ошибки (400–499)
            switch (status) {
                case 400: {
                    const data = error.response.data;
                    const message = [data?.detail, data?.error, data?.non_field_errors]
                        .flat().find(value => typeof value === 'string' && value.trim());
                    const text = message || i18n.t('api.dataError');
                    toast.warning(text, { toastId: 'validation-' + text });
                    break;
                }

                case 401:
                    if (error.config?.skipAuth) break;
                    // toastId гарантирует что сколько бы запросов ни упало с 401
                    // юзер увидит ровно ОДИН тост
                    toast.info(i18n.t('api.sessionExpired'), {
                        toastId: 'session-expired',
                    });
                    break;

                case 403:
                    toast.error(i18n.t('api.forbidden'), {
                        toastId: 'forbidden',
                    });
                    break;

                case 404:
                    // 404 часто летят на фоновые запросы — тихо игнорируем
                    // раскомментируй если нужно показывать:
                    // toast.warn(i18n.t('api.notFound'), { toastId: 'not-found' });
                    break;

                default:
                    toast.error(i18n.t('api.defaultError'), {
                        toastId: `error-${status}`,
                    });
            }

            return Promise.reject(error);
        }
    );
};
