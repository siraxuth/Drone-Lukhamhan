import { LIGHTSHOW_LION_IMAGE } from '@/lib/dronelightshow-media';
type Milestone = {
  id: string;
  date: string;
  dateLabel?: string;
  title: string;
  description: string;
  links?: readonly { href: string; label: string }[];
  image?: { src: string; alt: string; width: number; height: number; credit?: string };
};

// เพิ่มหมุดใหม่ได้ที่นี่ ใช้วันที่รูปแบบ YYYY-MM-DD หรือ YYYY หากรู้แค่ปี และตั้ง id ให้ต่างกัน
export const about = {
  title: 'ชมรมโดรน',
  school: 'ลือคำหาญวารินชำราบ',
  location: 'ลือคำหาญวารินชำราบ · อุบลราชธานี',
  introduction:
    'พวกเราเริ่มจากทีมแข่งหุ่นยนต์ของโรงเรียน พอได้ลองบินโดรนในปี 2568 ก็เอาทักษะเขียนโค้ดมาซ้อมทำภารกิจต่อ จากสนามแข่งในไทยไปถึงการนำผลงานไปจัดแสดงที่ฮ่องกง ควบคู่กับการทำเว็บให้รุ่นถัดไปลองบินได้ด้วยตัวเอง',
  cover: {
    src: '/about/club-awards.webp',
    alt: 'แถวโดรนและถ้วยรางวัลตั้งอยู่ด้านหน้าป้ายรางวัลการแข่งขันของโรงเรียน',
    caption: 'โดรนและรางวัลจากการแข่งขันของชมรม',
  },
};

export const milestones: readonly Milestone[] = [
  {
    id: 'robotics-roots',
    date: '2024',
    dateLabel: 'ก่อนเริ่มทำโดรน',
    title: 'พื้นฐานของทีมมาจากสนามหุ่นยนต์',
    description:
      'ก่อนจะเขียนโค้ดให้โดรนบิน นักเรียนลือคำหาญฯ เคยฝึกประกอบและเขียนโปรแกรมให้หุ่นยนต์ทำภารกิจมาก่อน มีหลักฐานว่าทีมลือคำหาญ 01 เข้าร่วมอบรมหุ่นยนต์ ส.ส.ท. ในปี 2561 และทีม GP-Tech ลือคำหาญ ผ่านรอบคัดเลือกออนไลน์ RoboRescue ในปี 2567 ประสบการณ์ทดสอบทีละคำสั่งและแก้ปัญหาหน้างานจึงติดตัวมาถึงสนามบิน',
    links: [
      {
        href: 'https://www.tpa.or.th/robot/files/2018/Robo-Rescue-cert-3.pdf',
        label: 'หลักฐานจาก ส.ส.ท. ปี 2561',
      },
      {
        href: 'https://www.tpa.or.th/robot/files/2024/cer-qualifying-RoboRescue-online.pdf',
        label: 'ผลคัดเลือก RoboRescue ปี 2567',
      },
    ],
  },
  {
    id: 'first-drones',
    date: '2025',
    dateLabel: 'ราวปี 2568',
    title: 'จากการอบรมสู่โดรนรุ่นบุกเบิก',
    description:
      'จากข้อมูลของชมรม จุดเริ่มต้นอยู่ราวปี 2568 หลังมีการอบรมเกี่ยวกับโดรน โรงเรียนสนใจจึงสั่งซื้อ LiteBee Ghost II มาเป็นชุดแรก นักเรียนเอาพื้นฐานจากสนามหุ่นยนต์มาลองสั่งให้โดรนบินตามเส้นทาง แล้วฝึกทำภารกิจสำหรับการแข่งขัน',
    links: [
      {
        href: 'https://resource.litebee.com/softwareDownload/file/1603080006262/Ghost%20II%20Manual%20V0.7.pdf',
        label: 'คู่มือโดรนรุ่น Ghost II',
      },
    ],
  },
  {
    id: 'young-pilot-2568-win',
    date: '2025-07-19',
    dateLabel: '19–20 ก.ค. 2568',
    title: 'GP-Tech ลือคำหาญ คว้าแชมป์ปีกหมุนประลองปัญญา',
    description:
      'ทีม GP-Tech ลือคำหาญ ชนะประเภทปีกหมุนประลองปัญญาในรายการหนูน้อยจ้าวเวหา ปี 2568 รอบคัดเลือกสนามที่ 3 ที่สำนักงานการวิจัยแห่งชาติ กรุงเทพฯ',
    image: {
      src: 'https://www.nrct.go.th/upload/news/pictures/pic-20252307-1753260542-561.jpg',
      width: 753,
      height: 457,
      alt: 'ภาพข่าวการแข่งขันหนูน้อยจ้าวเวหา รอบคัดเลือกสนามที่ 3 ปี 2568',
      credit: 'สำนักงานการวิจัยแห่งชาติ',
    },
    links: [{ href: 'https://www.nrct.go.th/news/detail/4855', label: 'ประกาศผลจาก วช.' }],
  },
  {
    id: 'young-pilot-2568-final',
    date: '2025-11-15',
    title: 'ผ่านเข้าสู่ 15 ทีมสุดท้ายของหนูน้อยจ้าวเวหา',
    description:
      'ทีมลือคำหาญติดหนึ่งในห้าทีมที่ผ่านเข้ารอบตัดสินประเภทปีกหมุนประลองปัญญา ภารกิจของประเภทนี้คือสั่งโดรนให้บินไปทิ้งสัมภาระตามจุดที่กำหนด',
    image: {
      src: 'https://gooduniversity.net/wp-content/uploads/2025/11/สำนักข่าวการศึกษาไทย-5.png',
      width: 940,
      height: 788,
      alt: 'ภาพข่าวการคัดเลือก 15 ทีมสุดท้ายของหนูน้อยจ้าวเวหา ปี 2568',
      credit: 'University News',
    },
    links: [{ href: 'https://gooduniversity.net/rcsa-59/', label: 'รายชื่อทีมที่ผ่านเข้าสู่รอบตัดสิน' }],
  },
  {
    id: 'nrct-66-drone-mission',
    date: '2025-11-26',
    dateLabel: 'พฤศจิกายน 2568',
    title: 'รองชนะเลิศสนามพิเศษ วช. ครบรอบ 66 ปี',
    description:
      'ในสนามพิเศษ Drone Mission ทีมลือคำหาญวารินชำราบได้รองชนะเลิศอันดับ 1 พร้อมโอกาสศึกษาดูงานต่างประเทศ ส่วนทีม GP-Tech ลือคำหาญ ได้รางวัลชมเชย',
    image: {
      src: 'https://cdn.dekgp.com/drone_lukhamhan/content/8e217e77-acd4-46fc-8103-ed826ee72a8a.webp',
      width: 1478,
      height: 1108,
      alt: 'ภาพผลงานสนามพิเศษ Drone Mission ครบรอบ 66 ปี วช.',
      credit: 'คลังผลงานชมรมโดรน',
    },
    links: [
      { href: 'https://drone.dekgp.com/works/cmvnrfndx0004sqsbj31vl0iu', label: 'ผลการแข่งขันจากชมรม' },
      { href: 'https://www.ryt9.com/s/prg/12770571', label: 'ข่าวผลการแข่งขันสนามพิเศษ' },
    ],
  },
  {
    id: 'inventors-day-2569',
    date: '2026-01-08',
    title: 'สามทีมได้รางวัลชมเชยในวันนักประดิษฐ์',
    description:
      'หนูน้อยจ้าวเวหา สนามคัดเลือกที่ 1 ที่ไบเทค บางนา ทีมลือคำหาญวารินชำราบและ LW-ROBOTIC ได้รางวัลชมเชยประเภทปีกหมุนประลองปัญญา ส่วน GP-Tech ลือคำหาญ ได้ชมเชยประเภทปีกหมุนประลองทักษะ',
    image: {
      src: 'https://www.nrct.go.th/upload/news/pictures/pic-20260901-1767954366-395.jpg',
      width: 703,
      height: 457,
      alt: 'ภาพข่าวหนูน้อยจ้าวเวหาในงานวันนักประดิษฐ์ ปี 2569',
      credit: 'สำนักงานการวิจัยแห่งชาติ',
    },
    links: [{ href: 'https://nrct.go.th/news/detail/6124', label: 'ประกาศผลจาก วช.' }],
  },
  {
    id: 'entech-day-2569',
    date: '2026-01-30',
    title: 'รองชนะเลิศโดรนเกษตรในงาน ENTECH DAY',
    description:
      'ทีมโรงเรียนลือคำหาญวารินชำราบได้รองชนะเลิศอันดับ 1 การแข่งขันโดรนขนาดเล็กเพื่อการเกษตร ระดับก่อนอุดมศึกษา ที่คณะวิศวกรรมศาสตร์ มหาวิทยาลัยอุบลราชธานี',
    links: [
      {
        href: 'https://enapp.ubu.ac.th/App/entech2026/List_activity.php?page=0',
        label: 'ผลการแข่งขันจากคณะวิศวกรรมศาสตร์',
      },
    ],
  },
  {
    id: 'ubon-drone-competition',
    date: '2026-02-09',
    dateLabel: '9–11 ก.พ. 2569',
    title: 'ชนะเลิศประเภทเขียนโปรแกรมที่ Ubon Drone Competition',
    description:
      'ในงานเกษตรอีสานใต้ที่มหาวิทยาลัยอุบลราชธานี นักเรียนได้ชนะเลิศ รองชนะเลิศอันดับ 1 และชมเชยในประเภทเขียนโปรแกรม รวมถึงชมเชยในประเภทบังคับบิน',
    image: {
      src: 'https://cdn.dekgp.com/drone_lukhamhan/content/9dd5a6da-2ef4-4e2c-adc5-bf8176be67e2.webp',
      width: 1439,
      height: 1080,
      alt: 'ภาพประกอบผลการแข่งขัน Ubon Drone Competition 2026',
      credit: 'คลังผลงานชมรมโดรน',
    },
    links: [
      { href: 'https://drone.dekgp.com/works/cmvnro66l0005sqsb2i8ee621', label: 'ผลการแข่งขันจากชมรม' },
      {
        href: 'https://www.ubu.ac.th/UBU2025/news.php?id=26931',
        label: 'ข่าวงานเกษตรอีสานใต้จาก ม.อุบลฯ',
      },
    ],
  },
  {
    id: 'light-show-qualifier-3',
    date: '2026-05-24',
    title: 'งานแปรอักษรจาก GP-Tech และ GP-Science ได้สองรางวัล',
    description:
      'นักเรียนสองทีมส่งแผนการบินโดรนแปรอักษรเข้ารอบคัดเลือกสนามที่ 3 ที่ วช. และได้รางวัลชมเชยในลำดับที่ 4 กับ 7',
    image: {
      src: 'https://cdn.dekgp.com/drone_lukhamhan/projects/c79a782b-9cf1-42b8-983b-553faa89cf9a.webp',
      width: 590,
      height: 332,
      alt: 'ภาพประกอบผลการแข่งขันโดรนแปรอักษรสนามคัดเลือกที่ 3',
      credit: 'คลังผลงานชมรมโดรน',
    },
    links: [
      { href: 'https://drone.dekgp.com/works/cmvnr18m00000sqsbjssbj583', label: 'ผลและภาพจากชมรม' },
      { href: 'https://nrct.go.th/news/detail/6788', label: 'ข่าวผลการแข่งขันจาก วช.' },
    ],
  },
  {
    id: 'young-pilot-2569-qualifier-2',
    date: '2026-06-07',
    title: 'ชนะปีกหมุนประลองปัญญาที่พิบูลมังสาหาร',
    description:
      'ลือคำหาญวารินชำราบได้ชนะเลิศ Drone Mission ประเภทปีกหมุนประลองปัญญาในหนูน้อยจ้าวเวหา รอบคัดเลือกสนามที่ 2 และได้สิทธิ์ไปแข่งรอบชิงประเทศ',
    image: {
      src: 'https://cdn.dekgp.com/drone_lukhamhan/content/9059bbec-b1e7-4cc3-915a-60417a54c6d3.webp',
      width: 960,
      height: 640,
      alt: 'ภาพประกอบรางวัลชนะเลิศปีกหมุนประลองปัญญา สนามที่ 2',
      credit: 'คลังผลงานชมรมโดรน',
    },
    links: [
      { href: 'https://drone.dekgp.com/works/cmvnr7sce0003sqsbkzmbagw4', label: 'ผลการแข่งขันจากชมรม' },
      {
        href: 'https://www.thaipbs.or.th/program/YoungPilot/episodes/115585',
        label: 'ชมการแข่งขันทาง Thai PBS',
      },
    ],
  },
  {
    id: 'light-show-qualifier-4',
    date: '2026-06-19',
    dateLabel: '19–21 มิ.ย. 2569',
    title: 'แผนการบินแปรอักษรได้ลำดับที่ 4 จาก 33 ทีม',
    description:
      'ทีมโรงเรียนได้รางวัลชมเชยจากการแข่งขันออกแบบแผนการบินโดรนแปรอักษร รอบคัดเลือกสนามที่ 4 ที่สำนักงานการวิจัยแห่งชาติ',
    image: {
      src: 'https://cdn.dekgp.com/drone_lukhamhan/content/6f650451-8ead-40d0-9af6-b4249da42ec2.webp',
      width: 1706,
      height: 960,
      alt: 'ภาพประกอบผลการแข่งขันโดรนแปรอักษรสนามคัดเลือกที่ 4',
      credit: 'คลังผลงานชมรมโดรน',
    },
    links: [
      { href: 'https://drone.dekgp.com/works/cmvnr2n1x0001sqsbhebigmuk', label: 'ผลและภาพจากชมรม' },
    ],
  },
  {
    id: 'young-pilot-2569-qualifier-3',
    date: '2026-07-19',
    title: 'รองชนะเลิศปีกหมุนประลองทักษะที่ยโสธร',
    description:
      'นักเรียน GP-Tech ได้รองชนะเลิศอันดับ 2 ประเภทปีกหมุนประลองทักษะ หนูน้อยจ้าวเวหา รอบคัดเลือกสนามที่ 3 ที่โรงเรียนคำเขื่อนแก้วชนูปถัมภ์ และได้สิทธิ์เข้ารอบชิงประเทศ',
    image: {
      src: 'https://cdn.dekgp.com/drone_lukhamhan/content/fc503e60-82d3-4387-a047-53def64b1a51.webp',
      width: 1477,
      height: 1108,
      alt: 'ภาพประกอบรางวัลรองชนะเลิศปีกหมุนประลองทักษะ สนามที่ 3',
      credit: 'คลังผลงานชมรมโดรน',
    },
    links: [
      { href: 'https://drone.dekgp.com/works/cmvnr5meh0002sqsbcwlpqil1', label: 'ผลการแข่งขันจากชมรม' },
      {
        href: 'https://www.thaipbs.or.th/program/YoungPilot/episodes/116531',
        label: 'ชมการแข่งขันทาง Thai PBS',
      },
      { href: 'https://nrct.go.th/news/detail/7128', label: 'ประกาศผลจาก วช.' },
    ],
  },
  {
    id: 'young-pilot-2569-final',
    date: '2026-09-13',
    title: 'สี่รางวัลในรอบชิงประเทศ',
    description:
      'ที่หนูน้อยจ้าวเวหา รอบชิงปี 2569 โรงเรียนได้รองชนะเลิศอันดับ 1 และ 2 ทั้งประเภทปีกหมุนประลองปัญญาและปีกหมุนประลองทักษะ รวมสี่รางวัล โดยทีมที่ได้รองอันดับ 1 ทั้งสองประเภทได้รับสิทธิ์ศึกษาดูงานต่างประเทศ',
    image: {
      src: 'https://cdn.dekgp.com/drone_lukhamhan/projects/cb6b950b-6dbb-4620-a592-3f7ddf6409f1.webp',
      width: 1448,
      height: 815,
      alt: 'ภาพประกอบผลงานรอบชิงหนูน้อยจ้าวเวหาปี 2569',
      credit: 'คลังผลงานชมรมโดรน',
    },
    links: [
      {
        href: 'https://drone.dekgp.com/works/cmvn5z6e6000035sbnhx3yic4',
        label: 'รายละเอียดรางวัลจากชมรม',
      },
      { href: 'https://www.newswit.com/th/ieklufh5aosu2ipw90yoeqnib9lmu3b1', label: 'ประกาศผลรอบชิง' },
    ],
  },
  {
    id: 'nrct-67-light-show',
    date: '2026-10-25',
    dateLabel: '25–28 ต.ค. 2569',
    title: 'รองชนะเลิศ Drone Light Show สนามพิเศษ',
    description:
      'ในงานครบรอบ 67 ปี วช. ทีม GP-TECH ลือคำหาญ ได้รองชนะเลิศอันดับ 1 จากการออกแบบแผนการบินโดรนแปรอักษร ส่วนทีมลือคำหาญวารินชำราบได้รางวัลชมเชย',
    image: {
      src: 'https://cdn.dekgp.com/drone_lukhamhan/content/61b0fac3-be48-45aa-9a91-9d1c47e34788.webp',
      width: 1477,
      height: 1108,
      alt: 'ภาพประกอบรางวัลการออกแบบแผนบินโดรนแปรอักษร สนามพิเศษ วช.',
      credit: 'คลังผลงานชมรมโดรน',
    },
    links: [
      { href: 'https://drone.dekgp.com/works/cmvs5am36000008lejmhgm3ms', label: 'ผลและภาพจากชมรม' },
    ],
  },
  {
    id: 'drone-learning-center',
    date: '2026-11-06',
    title: 'โรงเรียนเปิดศูนย์การเรียนรู้โดรน',
    description:
      'โรงเรียนเปิดศูนย์การเรียนรู้เทคโนโลยีและนวัตกรรมโดรนที่อาคารโสตทัศนศึกษา เพื่อเป็นพื้นที่เรียนและฝึกปฏิบัติด้านโดรนในโรงเรียน',
    image: {
      src: 'https://www.lukhamhan.ac.th/home/uploads/activities/1794641514_cover_7.jpg',
      width: 1369,
      height: 913,
      alt: 'ภาพพิธีเปิดศูนย์การเรียนรู้เทคโนโลยีและนวัตกรรมโดรน',
      credit: 'โรงเรียนลือคำหาญวารินชำราบ',
    },
    links: [
      {
        href: 'https://www.lukhamhan.ac.th/home/activity_detail.php?id=31',
        label: 'ข่าวและภาพพิธีเปิดจากโรงเรียน',
      },
    ],
  },
  {
    id: 'thai-pbs-simulator',
    date: '2026-11-15',
    title: 'Thai PBS พาไปดูเว็บซ้อมบินที่นักเรียนทำเอง',
    description:
      'รายการสุดสัปดาห์ กีฬามันส์ ไปที่โรงเรียนเพื่อดูเว็บฝึกเขียนโปรแกรมสั่งโดรน นักเรียนใช้สนามจำลองลองเส้นทางและแก้โค้ดก่อนเอาไปบินจริง ช่วยให้เริ่มซ้อมได้ง่ายขึ้นและลดความเสียหายกับอุปกรณ์',
    image: {
      src: 'https://content-images.thaipbs.or.th/imgpx1/unsafe/resizing_type:fit/size:1920:1080/format:webp/quality:75/aHR0cHM6Ly90aGFpcGJzLXByb2dyYW0tcHJvZHVjdGlvbi5zMy5hbWF6b25hd3MuY29tL2ltYWdlcy84ZERsOWZlU0gucG5n',
      width: 1920,
      height: 1080,
      alt: 'ภาพปกรายงานข่าวการทำเว็บจำลองฝึกบินโดรน',
      credit: 'Thai PBS',
    },
    links: [
      {
        href: 'https://www.thaipbs.or.th/program/SportWeekend/episodes/118843',
        label: 'ชมรายงานของ Thai PBS',
      },
    ],
  },
  {
    id: 'hong-kong-exhibition',
    date: '2026-11-19',
    title: 'สองทีมพาผลงาน Drone Mission ไปจัดแสดงที่ฮ่องกง',
    description:
      'ทีมลือคำหาญวารินชำราบและทีม GP-Tech 69 นำผลงานจาก Drone Mission ไปจัดแสดงใน Thailand Pavilion ที่งาน Asia Exhibition of Innovations and Inventions Hong Kong ครั้งที่ 6 และรับเกียรติบัตรจาก วช.',
    image: {
      src: 'https://www.nrct.go.th/upload/news/pictures/pic-20262011-1795140591-543.jpg',
      width: 828,
      height: 457,
      alt: 'ภาพข่าวทีมเยาวชนไทยนำผลงานโดรนไปจัดแสดงที่ฮ่องกง',
      credit: 'สำนักงานการวิจัยแห่งชาติ',
    },
    links: [{ href: 'https://www.nrct.go.th/news/detail/7674', label: 'ข่าวการจัดแสดงจาก วช.' }],
  },
  {
    id: 'club-website',
    date: '2026-10-25',
    title: 'รวบรวมบทเรียนและสนามซ้อมไว้บนเว็บ',
    description:
      'เราเอาโค้ดที่ใช้ซ้อมมาเขียนเป็นบทเรียนภาษาไทย แล้วทำสนามจำลองให้ลองสั่งโดรนขึ้นบิน บินตามเส้นทาง และกลับมาลงจอดได้บนจอ',
    links: [{ href: '/docs', label: 'เปิดบทเรียนโดรน' }],
    image: {
      src: '/field/mission-3d.webp',
      width: 1432,
      height: 805,
      alt: 'สนามจำลองภารกิจโดรนมองจากมุมสูง',
    },
  },
  {
    id: 'drone-dronelightshow',
    date: '2026-10-29',
    title: 'เพิ่มบทเรียนโดรนแปรอักษร',
    description:
      'เปิดอีกทางให้คนที่ชอบออกแบบได้ลองใช้ Blender จัดตำแหน่งจุดแสงให้เป็นตัวอักษรและรูปทรง แล้ววางจังหวะเปลี่ยนภาพทีละฉาก',
    image: {
      src: LIGHTSHOW_LION_IMAGE,
      width: 743,
      height: 528,
      alt: 'ตัวอย่างแผนการบินแปรอักษรรูปสิงโตและข้อความ 2569 ใน Blender',
      credit: 'บทเรียนโดรนแปรอักษรของชมรม',
    },
    links: [{ href: '/docs/dronelightshow', label: 'ดูบทเรียนแปรอักษร' }],
  },
  {
    id: 'rescue-simulator',
    date: '2026-11-27',
    title: 'พาสนามจำลองไปสู่งานกู้ภัย',
    description:
      'เพิ่มฉากแม่น้ำ ภูเขา ชายฝั่ง และโรงงาน ให้ลองใช้โดรนค้นหาคน ส่งสัมภาระ และทวนสัญญาณในสถานการณ์ที่ต่างกัน',
    links: [{ href: '/simulator/rescue', label: 'เปิดซิมกู้ภัย' }],
  },
];
