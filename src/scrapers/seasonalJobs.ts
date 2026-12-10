import 'dotenv/config';
import admZip from 'adm-zip';
import { supabase } from '../db/supabase';
import { errMsg } from '../utils/errors';
import { asArray, asRaw, type Raw } from '../utils/raw';

interface JobRecord {
  title: string;
  employer_name: string;
  location: string;
  wage: string;
  begin_date: string | null;
  end_date: string | null;
  case_number: string;
  job_order_pdf_url: string;
  phone_to_apply: string | null;
  email_to_apply: string | null;
  job_duties: string | null;
  workers_requested: number;
  full_time: string;
  // Meses de experiencia que pide el empleador (0 = no pide). null si la fuente no lo informa.
  min_experience_months: number | null;
  source: string;
}

// "0", "3", 12... -> meses; vacío o no numérico -> null (no se sabe), nunca 0 inventado
export function minExperienceMonths(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 600 ? Math.round(n) : null;
}

export async function scrapeSeasonalJobs(): Promise<JobRecord[]> {
  console.log('🚀 Descargando Feed Oficial de datos H-2B (DOL)...');

  try {
    let response: Response | null = null;
    const dateToTry = new Date();

    // Recorre los últimos 7 días intentando descargar el ZIP disponible más reciente
    for (let i = 0; i < 7; i++) {
      const formattedDate = dateToTry.toISOString().split('T')[0];
      const url = `https://api.seasonaljobs.dol.gov/datahub-search/sjCaseData/zip/h2b/${formattedDate}`;

      console.log(`🔎 Intentando descargar datos para la fecha: ${formattedDate}...`);

      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
      });

      if (res.ok) {
        response = res;
        console.log(`✅ Archivo encontrado y listo para procesar (Fecha: ${formattedDate})`);
        break;
      }

      // Resta 1 día para el siguiente intento si devuelve 404 o falla
      dateToTry.setDate(dateToTry.getDate() - 1);
    }

    if (!response || !response.ok) {
      throw new Error('No se encontró ningún archivo ZIP H-2B disponible en los últimos 7 días.');
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const zip = new admZip(buffer);
    const zipEntries = zip.getEntries();
    if (zipEntries.length === 0) throw new Error('El archivo ZIP está vacío.');

    const jsonFile = zipEntries[0];
    const rawData = JSON.parse(jsonFile.getData().toString('utf8'));
    const records = asArray(Array.isArray(rawData) ? rawData : (rawData.data || rawData.cases)).map(asRaw);

    console.log(`🔎 Se obtuvieron ${records.length} registros. Procesando datos...`);

    if (records.length === 0) return [];

    // Extractor profundo capaz de leer propiedades directas, anidadas u objetos anidables
    const getDeepVal = (item: Raw, keysToSearch: string[]): unknown => {
      if (!item) return null;

      // 1. Revisa todas las llaves de la raíz (ignorando mayúsculas/minúsculas)
      const rootKeys = Object.keys(item);
      for (const targetKey of keysToSearch) {
        const cleanTarget = targetKey.toLowerCase();
        const foundKey = rootKeys.find(k => k.toLowerCase() === cleanTarget);
        if (foundKey && item[foundKey] !== null && item[foundKey] !== undefined && item[foundKey] !== '') {
          return item[foundKey];
        }
      }

      // 2. Respaldo: si el dato no está en la raíz, revisa el primer worksite adicional
      const subContainers = [
        Array.isArray(item.employmentLocations) ? item.employmentLocations[0] : null
      ].filter(Boolean).map(asRaw);

      for (const container of subContainers) {
        if (typeof container === 'object') {
          const containerKeys = Object.keys(container);
          for (const targetKey of keysToSearch) {
            const cleanTarget = targetKey.toLowerCase();
            const foundKey = containerKeys.find(k => k.toLowerCase() === cleanTarget);
            if (foundKey && container[foundKey] !== null && container[foundKey] !== undefined && container[foundKey] !== '') {
              return container[foundKey];
            }
          }
        }
      }

      return null;
    };

    const jobsToSave = records
      .map((item): JobRecord | null => {
        const rawCaseNum = getDeepVal(item, ['caseNumber', 'case_number', 'casenumber', 'caseNum', 'id', 'jobOrderNumber']);
        const caseNum = rawCaseNum ? String(rawCaseNum).trim() : `DOL-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;

        // Título
        const title = getDeepVal(item, ['tempneedJobtitle', 'jobTitle', 'jobtitle', 'tempneedSocTitle', 'title']) || 'Trabajador H-2B';

        // Empresa
        const employer = getDeepVal(item, [
          'empBusinessName', 'empTradeName', 'empName', 'employerName'
        ]) || 'Empresa Registrada';

        // Salario
        const wageVal = getDeepVal(item, ['wageFrom', 'wageTo']);
        const wageUnit = getDeepVal(item, ['wagePer']) || 'hr';
        const wageFormatted = wageVal ? `$${wageVal} / ${String(wageUnit).toLowerCase()}` : 'Salario no especificado';

        // Ubicación
        const city = getDeepVal(item, ['jobCity', 'empCity', 'apdxaCity']) || '';
        const state = getDeepVal(item, ['jobState', 'empState', 'apdxaState']) || '';
        const location = city && state ? `${city}, ${state}` : (state || city || 'EE. UU.');

        // Contacto y detalles
        const phone = getDeepVal(item, ['emppocPhone', 'empPhone']) || null;
        const email = getDeepVal(item, ['emppocEmail']) || null;
        const duties = getDeepVal(item, ['tempneedDescription', 'jobDuties', 'jobDescription']) || null;
        const workers = getDeepVal(item, ['tempneedWkrPos', 'nbrWorkersRequested', 'numberOfWorkersRequested', 'workersRequested']) || 0;
        const fullTime = getDeepVal(item, ['fullTimePosition', 'fullTime']) || 'Yes';

        // Experiencia mínima que exige la oferta (campo del DOL, en meses)
        const minExp = minExperienceMonths(getDeepVal(item, ['jobMinexpmonths']));

        // Fechas
        const beginDate = getDeepVal(item, ['tempneedStart', 'jobstartdate', 'begin_date', 'jobStartDate']);
        const endDate = getDeepVal(item, ['tempneedEnd', 'jobenddate', 'end_date', 'jobEndDate']);

        const pdfUrl = getDeepVal(item, ['jobOrderUrl', 'pdfUrl']) || `https://seasonaljobs.dol.gov/job-order/${caseNum}`;

        return {
          title: String(title),
          employer_name: String(employer),
          location: String(location),
          wage: String(wageFormatted),
          begin_date: beginDate ? String(beginDate) : null,
          end_date: endDate ? String(endDate) : null,
          case_number: String(caseNum),
          job_order_pdf_url: String(pdfUrl),
          phone_to_apply: phone ? String(phone) : null,
          email_to_apply: email ? String(email) : null,
          job_duties: duties ? String(duties) : null,
          workers_requested: Number(workers) || 0,
          full_time: String(fullTime),
          min_experience_months: minExp,
          source: 'DOL'
        };
      })
      .filter((job): job is JobRecord => job !== null);

    console.log('\n--- MUESTRA DE DATOS MAPEADOS ---');
    

    // 1. Filtrar duplicados dentro del lote antes de enviar a Supabase
    const uniqueJobs = Array.from(
      new Map(jobsToSave.map(job => [job.case_number, job])).values()
    );

    console.log(`\n📦 Guardando/Actualizando ${uniqueJobs.length} ofertas únicas en Supabase...`);

    const batchSize = 100;
    for (let i = 0; i < uniqueJobs.length; i += batchSize) {
      const batch = uniqueJobs.slice(i, i + batchSize);

      const { error } = await supabase
        .from('jobs')
        .upsert(batch, { onConflict: 'case_number' });

      if (error) {
        console.error('❌ ERROR AL INSERTAR EN SUPABASE:', error);
      } else {
        console.log(`✅ Bloque ${Math.floor(i / batchSize) + 1} insertado con éxito`);
      }
    }

    console.log(`✅ ¡Sincronización completada!`);
    return jobsToSave;

  } catch (err) {
    console.error('❌ Error durante la ejecución:', errMsg(err) || err);
    return [];
  }
}